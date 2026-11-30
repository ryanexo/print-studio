import type { WindowAction } from '../../../shared/contracts'
import type { WindowOpenRequest, WindowState } from '../../../shared/interaction'
import type { createDesktopWindow } from '../desktop-window'
import type { createIpcManager, DesktopIpcScope } from '../ipc-manager'
import type { createWindowManager } from '../window-manager'

import { isManagedPageId } from '../window-registry'

/** 注册工作区窗口操作和受管页面的消息通道。 */
export function registerWindowIpc(
  { handle }: DesktopIpcScope,
  options: {
    desktop: Pick<
      ReturnType<typeof createDesktopWindow>,
      'action' | 'shellState'
    >
    ipc: Pick<ReturnType<typeof createIpcManager>, 'handlePage'>
    windows: ReturnType<typeof createWindowManager>
  },
): void {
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
    'window:page-action',
    (event) =>
      identifyPage(event) ??
      options.windows.getPrintPreviewSender(event.sender, event.senderFrame),
    options.windows.pageAction,
  )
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

  handle('window:state', options.desktop.shellState)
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
  handle('window:action', (action) => {
    const actions: WindowAction[] = [
      'close',
      'confirm-close',
      'copy',
      'cut',
      'devtools',
      'hide-to-tray',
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
