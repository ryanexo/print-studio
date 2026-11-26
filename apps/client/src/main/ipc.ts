import { pathToFileURL } from 'node:url'

import type { DesktopDialogRequest, WindowAction } from '../shared/contracts'
import type { WindowOpenRequest, WindowState } from '../shared/interaction'
import type { DesktopDialogIpcResult, DesktopIpcRequests } from '../shared/ipc'
import type { createJobQueue } from './core/queue'
import type { createIpcManager } from './interaction/ipc-manager'
import type { createNotificationManager } from './interaction/notification-manager'
import type { createWindowManager } from './interaction/window-manager'
import type { manageConnection } from './services/connection'
import type { createDiagnosticLog } from './services/diagnostics'
import type { createElectronExecutor } from './services/executor'
import type { createPairingApproval } from './services/pairing-approval'
import type { createPreferenceService } from './services/preferences'
import type { createPrinterSelection } from './services/printer-selection'
import type { createDesktopWindow } from './window'

import { isManagedPageId } from './interaction/window-registry'

const OWNER = 'desktop'

/** 将受限的桌面宿主操作绑定到主窗口的 IPC 请求。 */
export function registerDesktopIpc(options: {
  connection: Awaited<ReturnType<typeof manageConnection>>
  desktop: ReturnType<typeof createDesktopWindow>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  executor: ReturnType<typeof createElectronExecutor>
  getWindow: ReturnType<typeof createDesktopWindow>['get']
  ipc: ReturnType<typeof createIpcManager>
  mainFile: string
  notifications: ReturnType<typeof createNotificationManager>
  pairingApproval: ReturnType<typeof createPairingApproval>
  preferences: ReturnType<typeof createPreferenceService>
  printerSelection: ReturnType<typeof createPrinterSelection>
  queue: ReturnType<typeof createJobQueue>
  windows: ReturnType<typeof createWindowManager>
}): void {
  const { connection, diagnostics, executor, queue } = options
  const senderUrl = pathToFileURL(options.mainFile).href

  const scope = options.ipc.scope(() => {
    return { url: senderUrl, window: options.getWindow() }
  })
  function windowId(id: string): string {
    if (id === 'main') {
      return id
    }
    if (!/^[\w-]+$/.test(id)) {
      throw new Error('Invalid window ID')
    }
    return `client:${id}`
  }
  function isPublicWindow(id: string): boolean {
    return id === 'main' || id.startsWith('client:')
  }
  function publicState(state: WindowState): WindowState {
    return {
      ...state,
      id: state.id.startsWith('client:') ? state.id.slice(7) : state.id,
    }
  }
  function identifyPage(
    event: Electron.IpcMainInvokeEvent,
  ): string | undefined {
    return options.windows.getPageSender(event.sender, event.senderFrame)
  }
  options.ipc.handlePage('window:page-data', identifyPage, (id) =>
    options.windows.getData(id),
  )
  options.ipc.handlePage(
    'preference:get-theme',
    (event) =>
      options.windows.getPreferenceSender(event.sender, event.senderFrame),
    () => options.preferences.current(),
  )
  options.ipc.handlePage('window:page-action', identifyPage, (id, action) => {
    const window = options.windows.getNative(id)
    if (!window) {
      throw new Error('Window is unavailable')
    }
    if (action === 'close') {
      window.close()
    } else if (action === 'minimize' && window.isMinimizable()) {
      window.minimize()
    } else if (action === 'maximize' && window.isMaximizable()) {
      if (window.isMaximized()) {
        window.unmaximize()
      } else {
        window.maximize()
      }
    } else if (action !== 'minimize' && action !== 'maximize') {
      throw new Error('Invalid window action')
    }
  })
  options.ipc.handlePage('window:page-send', identifyPage, (id, value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('data' in value)
    ) {
      throw new Error('Invalid window message')
    }
    options.windows.send(id, windowId(value.id), value.data)
  })
  function handle<Channel extends keyof DesktopIpcRequests>(
    channel: Channel,
    action: (
      value: unknown,
    ) =>
      | DesktopIpcRequests[Channel]['output']
      | Promise<DesktopIpcRequests[Channel]['output']>,
  ): void {
    scope.handle(channel, action)
  }

  async function openDialog(
    request: DesktopDialogRequest,
  ): Promise<DesktopDialogIpcResult> {
    try {
      return await options.desktop.dialogs.open(request)
    } catch (error) {
      diagnostics.record(`对话框打开失败：${String(error)}`)
      return { error: true }
    }
  }

  handle('server:info', connection.info)
  handle('preference:initialize-theme', options.preferences.initialize)
  handle('preference:set-theme', (value) => {
    options.preferences.set(value)
  })
  handle('server:configure', async (value) => {
    try {
      return await connection.configure(value)
    } catch (error) {
      diagnostics.record(`保存连接配置失败：${String(error)}`)
      return null
    }
  })
  handle('server:reconnect', connection.reconnect)
  handle('server:select-tls-file', async () => {
    try {
      return await options.desktop.selectTlsFile()
    } catch (error) {
      diagnostics.record(`选择 TLS 文件失败：${String(error)}`)
      throw error
    }
  })
  handle('pairing:create', connection.createPairing)
  handle('pairing:approval', options.pairingApproval.current)
  handle('pairing:approval:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('approved' in value) ||
      typeof value.approved !== 'boolean'
    ) {
      throw new Error('Invalid pairing approval')
    }
    return options.pairingApproval.complete(value.id, value.approved)
  })
  handle('pairing:revoke', (id) => {
    if (typeof id !== 'string') {
      throw new Error('Invalid trust ID')
    }
    connection.revoke(id)
  })
  handle('preference:get-print', options.preferences.printPreferences)
  handle('preference:set-print', (value) => options.preferences.setPrint(value))
  handle('printers:list', (refresh) => executor.listPrinters(refresh === true))
  handle('printers:selection', options.printerSelection.current)
  handle('printers:selection:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('name' in value) ||
      (value.name !== null && typeof value.name !== 'string')
    ) {
      throw new Error('Invalid printer selection')
    }
    return options.printerSelection.complete(value.id, value.name)
  })
  handle('jobs:list', () => queue.listDesktop())
  handle('jobs:action', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('action' in value)
    ) {
      throw new Error('Invalid job action')
    }
    const { action, id } = value
    switch (action) {
      case 'cancel':
      case 'pause':
      case 'remove':
      case 'resume':
        return queue.actDesktop(OWNER, id, action)
      case 'reprint':
      case 'retry': {
        const overrides = 'overrides' in value ? value.overrides : undefined
        if (overrides === undefined) {
          return queue.actDesktop(OWNER, id, action)
        }
        if (typeof overrides !== 'object' || overrides === null) {
          throw new Error('Invalid print overrides')
        }
        const copies = 'copies' in overrides ? overrides.copies : undefined
        const printerName =
          'printerName' in overrides ? overrides.printerName : undefined
        if (
          copies !== undefined &&
          (typeof copies !== 'number' ||
            !Number.isSafeInteger(copies) ||
            copies < 1)
        ) {
          throw new Error('Invalid copies')
        }
        if (
          printerName !== undefined &&
          (typeof printerName !== 'string' ||
            !printerName.trim() ||
            printerName.length > 512)
        ) {
          throw new Error('Invalid printer name')
        }
        return queue.actDesktop(OWNER, id, action, { copies, printerName })
      }
      default:
        throw new Error('Invalid job action')
    }
  })
  handle('logs:list', diagnostics.list)
  handle('jobs:remove', (id) => typeof id === 'string' && queue.remove(id))
  handle('jobs:submit', (request) => queue.submit(OWNER, request))
  handle('window:state', options.desktop.shellState)
  handle('notification:show', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('title' in value) ||
      typeof value.title !== 'string' ||
      !('body' in value) ||
      typeof value.body !== 'string'
    ) {
      throw new Error('Invalid notification')
    }
    options.notifications.show({ body: value.body, title: value.title })
  })
  handle('window:get-all', () =>
    options.windows
      .getAll()
      .filter((window) => isPublicWindow(window.id))
      .map(publicState),
  )
  handle('window:close-all', () => options.windows.closeAll(isPublicWindow))
  handle('window:open', async (value) => {
    if (typeof value !== 'object' || value === null) {
      throw new Error('Invalid window options')
    }
    const request = value as Record<string, unknown>
    if (
      typeof request.id !== 'string' ||
      !/^[\w-]+$/.test(request.id) ||
      request.id === 'main' ||
      typeof request.type !== 'string' ||
      !['drawer', 'page', 'popup', 'tool'].includes(request.type) ||
      !isManagedPageId(request.page) ||
      (request.parentId !== undefined &&
        (typeof request.parentId !== 'string' ||
          !/^[\w-]+$/.test(request.parentId))) ||
      (request.title !== undefined && typeof request.title !== 'string') ||
      (request.singleton !== undefined &&
        typeof request.singleton !== 'boolean') ||
      (request.reuse !== undefined && typeof request.reuse !== 'boolean') ||
      (request.show !== undefined && typeof request.show !== 'boolean') ||
      (request.modal !== undefined && typeof request.modal !== 'boolean') ||
      (request.modal === true && request.parentId === undefined) ||
      (request.resizable !== undefined &&
        typeof request.resizable !== 'boolean') ||
      (request.maximizable !== undefined &&
        typeof request.maximizable !== 'boolean') ||
      (request.width !== undefined &&
        (!Number.isInteger(request.width) ||
          Number(request.width) < 200 ||
          Number(request.width) > 3000)) ||
      (request.height !== undefined &&
        (!Number.isInteger(request.height) ||
          Number(request.height) < 100 ||
          Number(request.height) > 3000)) ||
      (request.minWidth !== undefined &&
        (!Number.isInteger(request.minWidth) ||
          Number(request.minWidth) < 100 ||
          Number(request.minWidth) > 3000)) ||
      (request.minHeight !== undefined &&
        (!Number.isInteger(request.minHeight) ||
          Number(request.minHeight) < 100 ||
          Number(request.minHeight) > 3000)) ||
      (request.data !== undefined &&
        (typeof request.data !== 'object' ||
          request.data === null ||
          Array.isArray(request.data)))
    ) {
      throw new Error('Invalid window options')
    }
    const safe: WindowOpenRequest = {
      data: request.data as Record<string, unknown> | undefined,
      height: request.height as number | undefined,
      id: windowId(request.id),
      maximizable: request.maximizable as boolean | undefined,
      minHeight: request.minHeight as number | undefined,
      minWidth: request.minWidth as number | undefined,
      modal: request.modal as boolean | undefined,
      page: request.page,
      parentId:
        typeof request.parentId === 'string'
          ? windowId(request.parentId)
          : undefined,
      resizable: request.resizable as boolean | undefined,
      reuse: request.reuse as boolean | undefined,
      show: request.show as boolean | undefined,
      singleton: request.singleton as boolean | undefined,
      title: request.title as string | undefined,
      type: request.type as WindowOpenRequest['type'],
      width: request.width as number | undefined,
    }
    const state = await options.windows.open(safe)
    return publicState(state)
  })
  function checkedWindowId(value: unknown): string {
    if (typeof value !== 'string') {
      throw new Error('Invalid window ID')
    }
    return windowId(value)
  }
  handle('window:get', (value) => {
    const state = options.windows.get(checkedWindowId(value))
    return state ? publicState(state) : undefined
  })
  handle('window:send', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      !('data' in value)
    ) {
      throw new Error('Invalid window message')
    }
    options.windows.send('main', checkedWindowId(value.id), value.data)
  })
  handle('window:destroy', (value) => {
    const id = checkedWindowId(value)
    if (!id.startsWith('client:')) {
      throw new Error('Invalid window action')
    }
    options.windows.destroy(id)
  })
  handle('window:close', (value) =>
    options.windows.close(checkedWindowId(value)),
  )
  handle('window:focus', (value) =>
    options.windows.focus(checkedWindowId(value)),
  )
  handle('window:hide', (value) => options.windows.hide(checkedWindowId(value)))
  handle('window:show', (value) => options.windows.show(checkedWindowId(value)))
  handle('dialog:dismiss', (id) => {
    if (typeof id !== 'string') {
      throw new Error('Invalid dialog ID')
    }
    options.desktop.dialogs.dismiss(id)
  })
  handle('dialog:open', (value) => {
    if (typeof value !== 'object' || value === null) {
      throw new Error('Invalid dialog request')
    }
    const request = value as Record<string, unknown>
    if (
      typeof request.id !== 'string' ||
      !request.id ||
      typeof request.title !== 'string'
    ) {
      throw new Error('Invalid dialog request')
    }
    if (request.kind === 'notice' || request.kind === 'prompt') {
      if (
        (request.kind === 'notice' && typeof request.message !== 'string') ||
        (request.message !== undefined &&
          typeof request.message !== 'string') ||
        (request.cancelLabel !== undefined &&
          typeof request.cancelLabel !== 'string') ||
        (request.confirmLabel !== undefined &&
          typeof request.confirmLabel !== 'string') ||
        (request.defaultValue !== undefined &&
          typeof request.defaultValue !== 'string') ||
        (request.placeholder !== undefined &&
          typeof request.placeholder !== 'string') ||
        (request.width !== undefined &&
          (!Number.isInteger(request.width) ||
            Number(request.width) < 360 ||
            Number(request.width) > 3000)) ||
        (request.height !== undefined &&
          (!Number.isInteger(request.height) ||
            Number(request.height) < 200 ||
            Number(request.height) > 3000))
      ) {
        throw new Error('Invalid dialog request')
      }
      const common = {
        cancelLabel: request.cancelLabel,
        confirmLabel: request.confirmLabel,
        height: request.height as number | undefined,
        id: request.id,
        title: request.title,
        width: request.width as number | undefined,
      }
      if (request.kind === 'notice' && typeof request.message === 'string') {
        return openDialog({
          ...common,
          kind: 'notice',
          message: request.message,
        })
      }
      return openDialog({
        ...common,
        defaultValue: request.defaultValue as string | undefined,
        kind: 'prompt',
        message: request.message as string | undefined,
        placeholder: request.placeholder as string | undefined,
      })
    }
    if (typeof request.requestId !== 'string') {
      throw new Error('Invalid dialog request')
    }
    if (request.kind === 'pairing') {
      const approval = options.pairingApproval.current()
      if (!approval || approval.id !== request.requestId) {
        return null
      }
      return openDialog({
        id: request.id,
        kind: 'pairing',
        request: approval,
        title: request.title,
      })
    }
    if (request.kind === 'printer') {
      const selection = options.printerSelection.current()
      if (!selection || selection.id !== request.requestId) {
        return null
      }
      return openDialog({
        id: request.id,
        kind: 'printer',
        request: selection,
        title: request.title,
      })
    }
    throw new Error('Invalid dialog request')
  })
  handle('window:action', (action) => {
    const actions: WindowAction[] = [
      'close',
      'confirm-close',
      'copy',
      'cut',
      'devtools',
      'maximize',
      'minimize',
      'paste',
      'quit',
      'selectAll',
    ]
    if (
      typeof action !== 'string' ||
      !actions.includes(action as WindowAction)
    ) {
      throw new Error('Invalid window action')
    }
    options.desktop.action(action as WindowAction)
  })
}
