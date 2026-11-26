import type { IpcMainInvokeEvent } from 'electron'

import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PrintCanceledError } from '../main/core/queue'
import { createIpcManager } from '../main/interaction/ipc-manager'
import { createPrintPreview } from '../main/interaction/print-preview'
import { createWindowManager } from '../main/interaction/window-manager'

const mocks = vi.hoisted(() => {
  return {
    handlers: new Map<string, (event: IpcMainInvokeEvent) => unknown>(),
    load: vi.fn(),
  }
})

vi.mock('electron', () => {
  return {
    BrowserWindow: class extends EventEmitter {
      readonly focus = vi.fn()
      readonly show = vi.fn()
      readonly webContents = Object.assign(new EventEmitter(), {
        mainFrame: { url: '' },
        setWindowOpenHandler: vi.fn(),
      })
      private closed = false
      private url = ''

      destroy() {
        this.closed = true
        this.emit('closed')
      }

      getSize() {
        return [1000, 700]
      }

      isDestroyed() {
        return this.closed
      }

      isFocused() {
        return false
      }

      isMaximized() {
        return false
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
      handle(channel: string, handler: (event: IpcMainInvokeEvent) => unknown) {
        mocks.handlers.set(channel, handler)
      },
      removeHandler(channel: string) {
        mocks.handlers.delete(channel)
      },
    },
  }
})

/** 装配真实预览协调器及请求授权逻辑，替换 Electron 窗口和 IPC。 */
function fixture() {
  const windows = createWindowManager('.')
  const ipc = createIpcManager()
  const preview = createPrintPreview(windows)
  preview.register(ipc)
  const controller = new AbortController()
  const outcome = preview.review(
    { content: 'PDF', warnings: [] },
    {
      copies: 2,
      idempotencyKey: 'preview',
      input: {},
      printerName: 'office',
    },
    controller.signal,
  )
  const [state] = windows.getAll()
  const window = windows.getNative(state.id)
  if (!window) {
    throw new Error('Preview window missing')
  }
  return { controller, ipc, outcome, window, windows }
}

/** 从指定 frame 模拟调用已注册的预览请求。 */
function invoke(
  channel: string,
  sender: Electron.WebContents,
  senderFrame = sender.mainFrame,
): unknown {
  const handler = mocks.handlers.get(channel)
  if (!handler) {
    throw new Error(`Missing IPC handler: ${channel}`)
  }
  return handler({ sender, senderFrame } as IpcMainInvokeEvent)
}

describe('print preview interaction', () => {
  beforeEach(() => {
    mocks.handlers.clear()
    mocks.load.mockReset()
  })

  it('authorizes only the active preview main frame and clears its session after confirmation', async () => {
    const { ipc, outcome, window, windows } = fixture()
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
      pdf: 'PDF',
      printerName: 'office',
    })
    invoke('preview:confirm', webContents)
    await expect(outcome).resolves.toBeUndefined()
    expect(windows.getAll()).toEqual([])
    expect(() => invoke('preview:data', webContents)).toThrow(
      'Unauthorized page request',
    )
    ipc.dispose()
    expect(mocks.handlers.size).toBe(0)
  })

  it('rejects and destroys the window when a preview is canceled', async () => {
    const { controller, outcome, windows } = fixture()
    controller.abort()
    await expect(outcome).rejects.toBeInstanceOf(PrintCanceledError)
    expect(windows.getAll()).toEqual([])
  })

  it('does not wait for a decision after the preview reports a render failure', async () => {
    const { outcome, window, windows } = fixture()
    await vi.waitFor(() => expect(mocks.load).toHaveBeenCalledOnce())
    invoke('preview:fail', window.webContents)
    await expect(outcome).rejects.toThrow('Could not render the print preview')
    expect(windows.getAll()).toEqual([])
  })
})
