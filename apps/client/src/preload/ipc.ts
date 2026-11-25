import { ipcRenderer } from 'electron'

import type {
  DesktopIpcEvents,
  DesktopIpcMessages,
  DesktopIpcRequests,
} from '../shared/ipc'

/** 创建预加载脚本使用的受控通信适配器。 */
export function createPreloadIpc() {
  return {
    invoke<Channel extends keyof DesktopIpcRequests>(
      channel: Channel,
      ...args: undefined extends DesktopIpcRequests[Channel]['input']
        ? [value?: DesktopIpcRequests[Channel]['input']]
        : [value: DesktopIpcRequests[Channel]['input']]
    ): Promise<DesktopIpcRequests[Channel]['output']> {
      return ipcRenderer.invoke(channel, args[0]) as Promise<
        DesktopIpcRequests[Channel]['output']
      >
    },
    send<Channel extends keyof DesktopIpcMessages>(
      channel: Channel,
      value: DesktopIpcMessages[Channel],
    ): void {
      ipcRenderer.send(channel, value)
    },
    subscribe<Channel extends keyof DesktopIpcEvents>(
      channel: Channel,
      listener: (value: DesktopIpcEvents[Channel]) => void,
    ): () => void {
      const handler = (
        _event: Electron.IpcRendererEvent,
        value: DesktopIpcEvents[Channel],
      ) => listener(value)
      ipcRenderer.on(channel, handler)
      return () => ipcRenderer.removeListener(channel, handler)
    },
  }
}
