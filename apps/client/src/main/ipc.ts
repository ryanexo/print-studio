import { pathToFileURL } from 'node:url'

import type { WindowAction } from '../shared/contracts'
import type { WindowOpenRequest } from '../shared/interaction'
import type { DesktopIpcChannel } from '../shared/ipc'
import type { createJobQueue, PrintExecutor } from './core/queue'
import type { createIpcManager } from './interaction/ipc-manager'
import type { createNotificationManager } from './interaction/notification-manager'
import type { createWindowManager } from './interaction/window-manager'
import type { manageConnection } from './services/connection'
import type { createDiagnosticLog } from './services/diagnostics'
import type { createPairingApproval } from './services/pairing-approval'
import type { createPrinterSelection } from './services/printer-selection'
import type { createDesktopWindow } from './window'

const OWNER = 'desktop'

/** 将受限的桌面宿主操作绑定到主窗口的 IPC 请求。 */
export function registerDesktopIpc(options: {
  connection: Awaited<ReturnType<typeof manageConnection>>
  desktop: ReturnType<typeof createDesktopWindow>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  executor: PrintExecutor
  getWindow: ReturnType<typeof createDesktopWindow>['get']
  ipc: ReturnType<typeof createIpcManager>
  mainFile: string
  notifications: ReturnType<typeof createNotificationManager>
  pairingApproval: ReturnType<typeof createPairingApproval>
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
  function publicState(state: ReturnType<typeof options.windows.get>) {
    if (!state) {
      return undefined
    }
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
  function handle(
    channel: DesktopIpcChannel,
    action: (value: unknown) => unknown,
  ): void {
    scope.handle(channel, action)
  }

  handle('server:info', connection.info)
  handle('server:configure', connection.configure)
  handle('server:reconnect', connection.reconnect)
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
  handle('printers:list', executor.listPrinters)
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
  handle('jobs:list', () => queue.list())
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
  handle('window:manage', async (value) => {
    if (typeof value !== 'object' || value === null || !('action' in value)) {
      throw new Error('Invalid window request')
    }
    if (value.action === 'getAll') {
      return options.windows
        .getAll()
        .filter((window) => isPublicWindow(window.id))
        .map(publicState)
    }
    if (value.action === 'closeAll') {
      options.windows.closeAll(isPublicWindow)
      return
    }
    if (value.action === 'open') {
      if (
        !('options' in value) ||
        typeof value.options !== 'object' ||
        value.options === null
      ) {
        throw new Error('Invalid window options')
      }
      const request = value.options as Record<string, unknown>
      if (
        typeof request.id !== 'string' ||
        !/^[\w-]+$/.test(request.id) ||
        request.id === 'main' ||
        typeof request.type !== 'string' ||
        !['drawer', 'page', 'popup', 'tool'].includes(request.type) ||
        typeof request.url !== 'string' ||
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
      const safe: WindowOpenRequest & { url: string } = {
        data: request.data as Record<string, unknown> | undefined,
        height: request.height as number | undefined,
        id: windowId(request.id),
        maximizable: request.maximizable as boolean | undefined,
        minHeight: request.minHeight as number | undefined,
        minWidth: request.minWidth as number | undefined,
        modal: request.modal as boolean | undefined,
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
        url: request.url,
        width: request.width as number | undefined,
      }
      const state = await options.windows.open(safe)
      return publicState(state)
    }
    if (!('id' in value) || typeof value.id !== 'string') {
      throw new Error('Invalid window ID')
    }
    const id = windowId(value.id)
    if (value.action === 'get') {
      return publicState(options.windows.get(id))
    }
    if (value.action === 'send' && 'data' in value) {
      options.windows.send('main', id, value.data)
      return
    }
    if (value.action === 'destroy' && id.startsWith('client:')) {
      options.windows.destroy(id)
      return
    }
    if (
      value.action === 'close' ||
      value.action === 'focus' ||
      value.action === 'hide' ||
      value.action === 'show'
    ) {
      options.windows[value.action](id)
      return
    }
    throw new Error('Invalid window action')
  })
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
        return options.desktop.dialogs.open({
          ...common,
          kind: 'notice',
          message: request.message,
        })
      }
      return options.desktop.dialogs.open({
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
      return options.desktop.dialogs.open({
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
      return options.desktop.dialogs.open({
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
