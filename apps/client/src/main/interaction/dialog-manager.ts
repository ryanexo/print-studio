import type { BrowserWindow } from 'electron'

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import type {
  DesktopDialogRequest,
  DesktopDialogResult,
} from '@/shared/contracts'

import type { createIpcManager } from './ipc-manager'
import type { createWindowManager } from './window-manager'

interface PendingDialog {
  error?: unknown
  reject: (error: unknown) => void
  request: DesktopDialogRequest
  resolve: (result: DesktopDialogResult) => void
  result: DesktopDialogResult
  window?: BrowserWindow
}

/** 按顺序显示原生模态子窗口，并处理窗口关闭和请求取消。 */
export function createDialogManager(
  root: string,
  getParent: () => BrowserWindow | undefined,
  windows: ReturnType<typeof createWindowManager>,
) {
  const dialogFile = join(root, 'dist', 'ui', 'windows', 'dialog.html')
  const dialogUrl = pathToFileURL(dialogFile).href
  const pending: PendingDialog[] = []
  let active: PendingDialog | undefined

  function showNext(): void {
    if (active || pending.length === 0) {
      return
    }
    const entry = pending.shift()
    if (!entry) {
      return
    }
    const parent = getParent()
    if (!parent || parent.isDestroyed()) {
      entry.reject(new Error('Desktop window is unavailable'))
      showNext()
      return
    }
    let window: BrowserWindow
    try {
      window = windows.create({
        height:
          entry.request.kind === 'notice' || entry.request.kind === 'prompt'
            ? (entry.request.height ?? 240)
            : 380,
        id: `dialog:${entry.request.id}`,
        parentId: 'main',
        role: 'dialog',
        title: entry.request.title,
        width:
          entry.request.kind === 'notice' || entry.request.kind === 'prompt'
            ? entry.request.width
            : undefined,
      })
    } catch (error) {
      entry.reject(error)
      showNext()
      return
    }
    active = entry
    entry.window = window
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    window.webContents.on('render-process-gone', (_event, details) => {
      entry.error = new Error(`Dialog renderer stopped: ${details.reason}`)
      window.destroy()
    })
    window.on('closed', () => {
      if (active !== entry) {
        return
      }
      active = undefined
      if (entry.error) {
        entry.reject(entry.error)
      } else {
        entry.resolve(entry.result)
      }
      showNext()
    })
    void window.loadFile(dialogFile).then(
      () => {
        if (!window.isDestroyed()) {
          window.show()
        }
      },
      (error: unknown) => {
        if (active === entry && !window.isDestroyed()) {
          entry.error = error
          window.destroy()
        }
      },
    )
  }

  /** 在运行时 IPC 管理器中注册模态对话框的通道。 */
  function registerIpc(ipc: ReturnType<typeof createIpcManager>): void {
    const scope = ipc.scope(() => {
      return { url: dialogUrl, window: active?.window }
    })
    scope.handle('dialog:request', () => {
      if (!active) {
        throw new Error('Dialog is unavailable')
      }
      return active.request
    })
    scope.on('dialog:theme', (theme: unknown) => {
      if (theme === 'dark' || theme === 'light') {
        active?.window?.setBackgroundColor(
          theme === 'dark' ? '#1a2330' : '#ffffff',
        )
      }
    })
    scope.on('dialog:complete', (result: unknown) => {
      const entry = active
      if (!entry) {
        return
      }
      if (
        result !== null &&
        !(
          entry.request.kind !== 'printer' &&
          entry.request.kind !== 'prompt' &&
          result === true
        ) &&
        !(entry.request.kind === 'prompt' && typeof result === 'string') &&
        !(
          entry.request.kind === 'printer' &&
          typeof result === 'string' &&
          entry.request.request.printers.some(
            (printer) => printer.name === result,
          )
        )
      ) {
        return
      }
      entry.result = result as DesktopDialogResult
      entry.window?.close()
    })
  }

  return {
    cancelAll(): void {
      for (const entry of pending.splice(0)) {
        entry.resolve(null)
      }
      active?.window?.close()
    },
    dismiss(id: string): void {
      const index = pending.findIndex((entry) => entry.request.id === id)
      if (index >= 0) {
        const [entry] = pending.splice(index, 1)
        entry.resolve(null)
      } else if (active?.request.id === id) {
        active.window?.close()
      }
    },
    focus(): boolean {
      const window = active?.window
      if (!window || window.isDestroyed()) {
        return false
      }
      if (window.isVisible()) {
        window.focus()
      }
      return true
    },
    open(request: DesktopDialogRequest): Promise<DesktopDialogResult> {
      if (
        active?.request.id === request.id ||
        pending.some((entry) => entry.request.id === request.id)
      ) {
        throw new Error('Duplicate dialog ID')
      }
      return new Promise((resolve, reject) => {
        pending.push({ reject, request, resolve, result: null })
        showNext()
      })
    },
    registerIpc,
  }
}
