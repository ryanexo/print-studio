import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from 'electron'

import { ipcMain } from 'electron'

import type { DesktopIpcMessages, DesktopIpcRequests } from '@/shared/ipc'

interface IpcScope {
  url: string
  window: BrowserWindow | undefined
}

/** 注册经窗口、主 frame 和地址校验的桌面 IPC。 */
export function createIpcManager() {
  const cleanup: (() => void)[] = []

  function authorized(
    event: IpcMainEvent | IpcMainInvokeEvent,
    scope: IpcScope,
  ): boolean {
    const { window } = scope
    return Boolean(
      window &&
      !window.isDestroyed() &&
      event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame &&
      event.senderFrame.url === scope.url,
    )
  }

  return {
    dispose(): void {
      for (const release of cleanup.splice(0)) {
        release()
      }
    },
    handlePage<Channel extends keyof DesktopIpcRequests>(
      channel: Channel,
      identify: (event: IpcMainInvokeEvent) => string | undefined,
      action: (
        id: string,
        value: unknown,
      ) =>
        | DesktopIpcRequests[Channel]['output']
        | Promise<DesktopIpcRequests[Channel]['output']>,
    ): void {
      ipcMain.handle(channel, (event, value: unknown) => {
        const id = identify(event)
        if (!id) {
          throw new Error('Unauthorized page request')
        }
        return action(id, value)
      })
      cleanup.push(() => ipcMain.removeHandler(channel))
    },
    scope(resolve: () => IpcScope) {
      return {
        handle<Channel extends keyof DesktopIpcRequests>(
          channel: Channel,
          action: (
            value: unknown,
          ) =>
            | DesktopIpcRequests[Channel]['output']
            | Promise<DesktopIpcRequests[Channel]['output']>,
        ): void {
          ipcMain.handle(channel, (event, value: unknown) => {
            if (!authorized(event, resolve())) {
              throw new Error('Unauthorized desktop request')
            }
            return action(value)
          })
          cleanup.push(() => ipcMain.removeHandler(channel))
        },
        on<Channel extends keyof DesktopIpcMessages>(
          channel: Channel,
          action: (value: unknown) => void,
        ): void {
          const listener = (event: IpcMainEvent, value: unknown) => {
            if (authorized(event, resolve())) {
              action(value)
            }
          }
          ipcMain.on(channel, listener)
          cleanup.push(() => ipcMain.removeListener(channel, listener))
        },
      }
    },
  }
}

/** 一组共享工作区发送者校验的请求和消息注册方法。 */
export type DesktopIpcScope = ReturnType<
  ReturnType<typeof createIpcManager>['scope']
>
