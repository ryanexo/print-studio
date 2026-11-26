import type { BrowserWindow } from 'electron'

import { app, dialog, Menu, session } from 'electron'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { DesktopShellState, WindowAction } from '@/shared/contracts'
import type { DesktopIpcEvents } from '@/shared/ipc'

import type { createWindowManager } from './window-manager'

import { createDialogManager } from './dialog-manager'
import { canReceiveWindowEvent } from './window-registry'

/** 管理自定义桌面窗口和受限的窗口操作。 */
export function createDesktopWindow(
  root: string,
  onClosed: () => void,
  windows: ReturnType<typeof createWindowManager>,
) {
  let mainWindow: BrowserWindow | undefined
  let developerToolsWindow: BrowserWindow | undefined
  let closeConfirmed = false
  let disposed = false
  const dialogs = createDialogManager(() => mainWindow, windows)
  const uiDirectory = `${resolve(root, 'dist', 'ui')}${sep}`.toLowerCase()
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const inspector =
      typeof details.webContentsId === 'number' &&
      [mainWindow].some((window) => {
        return (
          window &&
          !window.isDestroyed() &&
          window.webContents.devToolsWebContents?.id === details.webContentsId
        )
      })
    if (inspector) {
      callback({ cancel: false })
      return
    }
    let bundledFile = false
    if (details.url.startsWith('file:')) {
      try {
        const path = resolve(fileURLToPath(details.url)).toLowerCase()
        bundledFile =
          !['image', 'media', 'xhr'].includes(details.resourceType) &&
          path.startsWith(uiDirectory)
      } catch {
        bundledFile = false
      }
    }
    const allowed =
      bundledFile ||
      windows.allowsDevelopmentRequest(details) ||
      details.url.startsWith('devtools:') ||
      details.url.startsWith('data:') ||
      details.url.startsWith('blob:') ||
      details.url.startsWith('about:')
    callback({ cancel: !allowed })
  })

  function shellState(): DesktopShellState {
    return {
      developer: !app.isPackaged || process.env.PRINT_STUDIO_DEVELOPER === '1',
      maximized: Boolean(
        mainWindow?.isMaximized() || mainWindow?.isFullScreen(),
      ),
      version: app.getVersion(),
    }
  }

  function registerQuitShortcut(window: BrowserWindow): void {
    window.webContents.on('before-input-event', (event, input) => {
      const shortcut =
        process.platform === 'darwin' ? input.meta : input.control
      if (
        input.type === 'keyDown' &&
        input.key.toLowerCase() === 'q' &&
        shortcut &&
        !input.alt &&
        !input.shift
      ) {
        event.preventDefault()
        mainWindow?.close()
      }
    })
  }

  function performAction(action: WindowAction): void {
    const window = mainWindow
    if (!window || window.isDestroyed()) {
      return
    }
    switch (action) {
      case 'close':
        window.close()
        break
      case 'confirm-close':
        closeConfirmed = true
        dialogs.cancelAll()
        developerToolsWindow?.close()
        window.close()
        break
      case 'copy':
      case 'cut':
      case 'paste':
      case 'selectAll':
        window.webContents[action]()
        break
      case 'devtools':
        if (shellState().developer) {
          openDeveloperTools(window)
        }
        break
      case 'maximize':
        if (window.isFullScreen()) {
          window.setFullScreen(false)
        } else if (window.isMaximized()) {
          window.unmaximize()
        } else {
          window.maximize()
        }
        break
      case 'minimize':
        window.minimize()
        break
      case 'quit':
        window.close()
        break
    }
  }

  function openDeveloperTools(window: BrowserWindow): void {
    if (developerToolsWindow && !developerToolsWindow.isDestroyed()) {
      if (developerToolsWindow.isMinimized()) {
        developerToolsWindow.restore()
      }
      developerToolsWindow.show()
      developerToolsWindow.focus()
      return
    }
    const inspector = windows.create({
      id: 'devtools',
      parentId: 'main',
      role: 'developer-tools',
      title: '开发者工具',
    })
    developerToolsWindow = inspector
    inspector.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith('devtools:')) {
        event.preventDefault()
      }
    })
    inspector.on('close', (event) => {
      event.preventDefault()
      if (!window.isDestroyed()) {
        window.webContents.closeDevTools()
      }
      if (!inspector.isDestroyed()) {
        inspector.destroy()
      }
    })
    inspector.on('closed', () => {
      window.webContents.removeListener('devtools-closed', closeInspector)
      if (developerToolsWindow === inspector) {
        developerToolsWindow = undefined
      }
    })
    function closeInspector(): void {
      if (!inspector.isDestroyed()) {
        inspector.destroy()
      }
    }
    window.webContents.once('devtools-closed', closeInspector)
    try {
      window.webContents.setDevToolsWebContents(inspector.webContents)
      window.webContents.openDevTools({ mode: 'detach' })
      inspector.show()
    } catch (error) {
      inspector.destroy()
      throw error
    }
  }

  /** 加载工作区；启动被取消时销毁仍在加载的窗口。 */
  async function openWindow(signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    closeConfirmed = false
    const window = windows.create({
      id: 'main',
      role: 'workspace',
      title: 'Print Studio',
    })
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    registerQuitShortcut(window)
    window.webContents.on('will-prevent-unload', (event) => {
      if (closeConfirmed) {
        event.preventDefault()
      }
    })
    mainWindow = window
    function publishWindowState(): void {
      window.webContents.send('window:state', shellState().maximized)
    }
    window.on('maximize', publishWindowState)
    window.on('unmaximize', publishWindowState)
    window.on('enter-full-screen', publishWindowState)
    window.on('leave-full-screen', publishWindowState)
    window.on('close', (event) => {
      if (
        closeConfirmed ||
        window.webContents.isLoadingMainFrame() ||
        window.webContents.isCrashed()
      ) {
        dialogs.cancelAll()
        return
      }
      event.preventDefault()
      developerToolsWindow?.hide()
      window.show()
      window.focus()
      window.webContents.send('window:close-requested')
    })
    window.on('closed', () => {
      dialogs.cancelAll()
      mainWindow = undefined
      if (!disposed) {
        onClosed()
      }
    })
    let rejectCancellation: (reason: unknown) => void = () => {}
    const cancellation = new Promise<never>((_resolve, reject) => {
      rejectCancellation = reject
    })
    /** 中断首屏加载，唤醒等待页面加载 的启动流程。 */
    function abort(): void {
      rejectCancellation(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
    try {
      Menu.setApplicationMenu(null)
      await Promise.race([
        window.loadURL(windows.getBuiltinPageUrl('workspace')),
        cancellation,
      ])
    } catch (error) {
      if (!window.isDestroyed()) {
        window.destroy()
      }
      throw error
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }

  /** 使用主窗口打开系统文件选择器，只返回用户选中的文件路径。 */
  async function selectTlsFile(): Promise<null | string> {
    if (!mainWindow || mainWindow.isDestroyed()) {
      throw new Error('主窗口不可用')
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
    })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  return {
    action: performAction,
    dialogs,
    dispose() {
      disposed = true
      dialogs.cancelAll()
      session.defaultSession.webRequest.onBeforeRequest(null)
    },
    focus() {
      developerToolsWindow?.hide()
      if (mainWindow?.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow?.show()
      if (!dialogs.focus()) {
        mainWindow?.focus()
      }
    },
    get: () => mainWindow,
    isAvailable: () => Boolean(mainWindow && !mainWindow.isDestroyed()),
    isCloseConfirmed: () => closeConfirmed,
    open: openWindow,
    publish<Channel extends keyof DesktopIpcEvents>(
      channel: Channel,
      value: DesktopIpcEvents[Channel],
    ): void {
      if (
        mainWindow &&
        !mainWindow.isDestroyed() &&
        canReceiveWindowEvent('workspace', channel)
      ) {
        mainWindow.webContents.send(channel, value)
      }
    },
    requestClose(): void {
      mainWindow?.close()
    },
    selectTlsFile,
    shellState,
  }
}
