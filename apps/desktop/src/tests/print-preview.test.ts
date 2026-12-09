import type { IpcMainInvokeEvent } from 'electron'

import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PreparedPrint } from '../main/core/queue'
import type { PrintWindowUpdate } from '../shared/contracts'

import { PrintCanceledError } from '../main/core/queue'
import { createIpcManager } from '../main/interaction/ipc-manager'
import { registerWindowIpc } from '../main/interaction/ipc/windows'
import { createPrintPreview } from '../main/interaction/print-preview'
import { createWindowManager } from '../main/interaction/window-manager'

const mocks = vi.hoisted(() => {
  return {
    handlers: new Map<
      string,
      (event: IpcMainInvokeEvent, value?: unknown) => unknown
    >(),
    load: vi.fn(),
    options: [] as Electron.BrowserWindowConstructorOptions[],
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class extends EventEmitter {
      readonly close = vi.fn(() => this.destroy())
      readonly focus = vi.fn()
      private maximized = false
      readonly maximize = vi.fn(() => {
        this.maximized = true
        this.emit('maximize')
      })
      readonly minimize = vi.fn()
      readonly moveTop = vi.fn()
      readonly setAlwaysOnTop = vi.fn()
      readonly show = vi.fn()
      readonly unmaximize = vi.fn(() => {
        this.maximized = false
        this.emit('unmaximize')
      })
      readonly webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: '' },
        send: vi.fn(),
        setWindowOpenHandler: vi.fn(),
      })
      private closed = false
      private url = ''
      constructor(options: Electron.BrowserWindowConstructorOptions) {
        super()
        mocks.options.push(options)
      }

      destroy() {
        this.closed = true
        this.emit('closed')
      }

      getSize() {
        return [1000, 700]
      }

      isAlwaysOnTop() {
        return false
      }

      isDestroyed() {
        return this.closed
      }

      isFocused() {
        return false
      }

      isMaximizable() {
        return true
      }

      isMaximized() {
        return this.maximized
      }

      isMinimizable() {
        return true
      }

      isMinimized() {
        return false
      }

      isVisible() {
        return this.show.mock.calls.length > 0
      }

      async loadURL(url: string) {
        this.url = url
        this.webContents.mainFrame.url = this.url
        await mocks.load(url)
      }
    },
    ipcMain: {
      handle(
        channel: string,
        handler: (event: IpcMainInvokeEvent, value?: unknown) => unknown,
      ) {
        mocks.handlers.set(channel, handler)
      },
      removeHandler(channel: string) {
        mocks.handlers.delete(channel)
      },
    },
  }
})

/** 装配真实预览协调器及请求授权逻辑，替换 Electron 窗口和 IPC。 */
async function fixture() {
  const windows = createWindowManager('.')
  windows.create({ id: 'main', role: 'workspace' })
  const ipc = createIpcManager()
  const preview = createPrintPreview(windows)
  preview.register(ipc)
  registerWindowIpc(
    ipc.scope(() => {
      return {
        url: windows.getBuiltinPageUrl('workspace'),
        window: windows.getNative('main'),
      }
    }),
    {
      desktop: { action: vi.fn(), shellState: vi.fn() },
      ipc,
      windows,
    },
  )
  preview.configure({
    listPrinters: async () => {
      const printers = [
        {
          description: '',
          displayName: 'Office',
          isDefault: true,
          name: 'office',
        },
      ]
      return printers
    },
    openPrinterPreferences: async () => {},
    prepare: async () => {
      return { content: 'PDF', warnings: [] }
    },
  })
  preview.workspaceReady()
  const controller = new AbortController()
  const outcome = preview.review(
    { content: 'PDF', warnings: [] },
    {
      copies: 2,
      document: { pages: [{}] },
      idempotencyKey: 'preview',
      input: {},
      printerName: 'office',
    },
    controller.signal,
  )
  const state = await vi.waitFor(() => {
    const found = windows
      .getAll()
      .find((entry) => entry.id.startsWith('print:preview:'))
    if (!found) {
      throw new Error('Preview window missing')
    }
    return found
  })
  const window = windows.getNative(state.id)
  if (!window) {
    throw new Error('Preview window missing')
  }
  return { controller, ipc, outcome, preview, window, windows }
}

/** 从指定 frame 模拟调用已注册的预览请求。 */
function invoke(
  channel: string,
  sender: Electron.WebContents,
  senderFrame = sender.mainFrame,
  value?: unknown,
): unknown {
  const handler = mocks.handlers.get(channel)
  if (!handler) {
    throw new Error(`Missing IPC handler: ${channel}`)
  }
  return handler({ sender, senderFrame } as IpcMainInvokeEvent, value)
}

describe('print preview interaction', () => {
  beforeEach(() => {
    mocks.handlers.clear()
    mocks.load.mockReset()
    mocks.options.length = 0
  })

  it('raises the queued print preview after its page has loaded, not the workspace', async () => {
    let finishLoad: (() => void) | undefined
    mocks.load.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishLoad = resolve
        }),
    )
    const { controller, ipc, outcome, window, windows } = await fixture()
    expect(window.moveTop).not.toHaveBeenCalled()
    finishLoad?.()
    await vi.waitFor(() => expect(window.moveTop).toHaveBeenCalledOnce())
    expect(windows.getNative('main')?.moveTop).not.toHaveBeenCalled()
    controller.abort()
    await expect(outcome).rejects.toThrow(PrintCanceledError)
    ipc.dispose()
  })

  it('authorizes only the active preview main frame and clears its session after confirmation', async () => {
    const { ipc, outcome, window, windows } = await fixture()
    const { webContents } = window
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    const foreignFrame = Object.create(
      webContents.mainFrame,
    ) as Electron.WebFrameMain
    expect(() => invoke('preview:confirm', webContents, foreignFrame)).toThrow(
      'Unauthorized page request',
    )
    expect(invoke('preview:data', webContents)).toMatchObject({
      copies: 2,
      preview: { pdf: 'PDF' },
      printerName: 'office',
    })
    expect(mocks.options.at(-1)).toMatchObject({
      frame: false,
      modal: true,
      movable: true,
      parent: windows.getNative('main'),
    })
    await invoke('preview:confirm', webContents)
    await expect(outcome).resolves.toMatchObject({
      prepared: { content: 'PDF' },
      request: { copies: 2 },
    })
    expect(windows.getAll()).toHaveLength(1)
    expect(() => invoke('preview:data', webContents)).toThrow(
      'Unauthorized page request',
    )
    ipc.dispose()
    expect(mocks.handlers.size).toBe(0)
  })

  it('restricts titlebar actions to the preview main frame and publishes window state', async () => {
    const { ipc, outcome, window, windows } = await fixture()
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    const { webContents } = window
    const foreignFrame = Object.create(
      webContents.mainFrame,
    ) as Electron.WebFrameMain

    expect(() =>
      invoke('window:page-action', webContents, foreignFrame, 'close'),
    ).toThrow('Unauthorized page request')
    expect(() => invoke('window:page-data', webContents)).toThrow(
      'Unauthorized page request',
    )
    expect(() =>
      invoke('window:page-action', webContents, webContents.mainFrame, 'quit'),
    ).toThrow('Invalid window action')

    invoke('window:page-action', webContents, webContents.mainFrame, 'minimize')
    expect(window.minimize).toHaveBeenCalledOnce()
    invoke('window:page-action', webContents, webContents.mainFrame, 'maximize')
    expect(webContents.send).toHaveBeenLastCalledWith('window:page-state', true)
    invoke('window:page-action', webContents, webContents.mainFrame, 'maximize')
    expect(webContents.send).toHaveBeenLastCalledWith(
      'window:page-state',
      false,
    )
    invoke('window:page-action', webContents, webContents.mainFrame, 'close')

    await expect(outcome).rejects.toBeInstanceOf(PrintCanceledError)
    expect(windows.getAll()).toHaveLength(1)
    expect(() =>
      invoke('window:page-action', webContents, webContents.mainFrame, 'close'),
    ).toThrow('Unauthorized page request')
    ipc.dispose()
  })

  it('rejects and destroys the window when a preview is canceled', async () => {
    const { controller, outcome, windows } = await fixture()
    controller.abort()
    await expect(outcome).rejects.toBeInstanceOf(PrintCanceledError)
    expect(windows.getAll()).toHaveLength(1)
  })

  it('preserves the active modal when an intermediate request is canceled', async () => {
    const { outcome, preview, window, windows } = await fixture()
    const controller = new AbortController()
    const request = {
      copies: 1,
      document: { pages: [{}] },
      idempotencyKey: 'next',
      input: {},
      printerName: 'office',
    }
    const prepared = { content: 'PDF', warnings: [] }
    const canceled = preview.review(prepared, request, controller.signal)
    controller.abort()
    await expect(canceled).rejects.toBeInstanceOf(PrintCanceledError)

    const next = preview.review(prepared, request, new AbortController().signal)
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    expect(windows.getAll()).toHaveLength(2)
    await invoke('preview:confirm', window.webContents)
    await outcome

    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2))
    const nextId = windows.getAll().find((entry) => entry.id !== 'main')?.id
    const nextWindow = nextId ? windows.getNative(nextId) : undefined
    if (!nextWindow) {
      throw new Error('Second preview window missing')
    }
    await invoke('preview:confirm', nextWindow.webContents)
    await expect(next).resolves.toMatchObject({ request })
  })

  it('does not wait for a decision after the preview reports a render failure', async () => {
    const { outcome, window, windows } = await fixture()
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    invoke('preview:fail', window.webContents)
    await expect(outcome).rejects.toThrow('Could not render the print preview')
    expect(windows.getAll()).toHaveLength(1)
  })

  it('ignores an older layout and confirms the latest selected settings', async () => {
    const { outcome, preview, window } = await fixture()
    const pending = new Map<number, (value: PreparedPrint) => void>()
    preview.configure({
      listPrinters: async () => [
        {
          description: '',
          displayName: 'Office',
          isDefault: true,
          name: 'office',
        },
      ],
      openPrinterPreferences: async () => {},
      prepare: (request) =>
        new Promise((resolve) => pending.set(request.copies, resolve)),
    })
    const settings = { options: { mode: 'preview' }, printerName: 'office' }
    const first = invoke(
      'preview:update',
      window.webContents,
      window.webContents.mainFrame,
      { ...settings, copies: 2 },
    ) as Promise<PrintWindowUpdate>
    const second = invoke(
      'preview:update',
      window.webContents,
      window.webContents.mainFrame,
      { ...settings, copies: 3 },
    ) as Promise<PrintWindowUpdate>
    const latest: PreparedPrint = {
      content: '<html>latest</html>',
      format: 'html',
      pages: 1,
      sheet: { height: 200, width: 100 },
      warnings: [],
    }
    pending.get(3)?.(latest)
    await expect(second).resolves.toMatchObject({
      preview: { html: latest.content },
    })
    pending.get(2)?.({ content: 'old', warnings: [] })
    await expect(first).resolves.toEqual({ error: 'render' })
    await invoke('preview:confirm', window.webContents)
    await expect(outcome).resolves.toMatchObject({
      prepared: latest,
      request: { copies: 3 },
    })
  })

  it('releases an aborted preview even if the window is still loading', async () => {
    mocks.load.mockImplementation(() => new Promise(() => {}))
    const { controller, outcome, windows } = await fixture()
    controller.abort()
    await expect(outcome).rejects.toBeInstanceOf(PrintCanceledError)
    expect(windows.getAll()).toHaveLength(1)
  })
})
