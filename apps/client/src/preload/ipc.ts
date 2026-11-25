import { ipcRenderer } from 'electron'

import type { DesktopIpcChannel } from '../shared/ipc'

/** 创建预加载脚本使用的受控通信适配器。 */
export function createPreloadIpc() {
  return {
    invoke<T>(channel: DesktopIpcChannel, value?: unknown): Promise<T> {
      return ipcRenderer.invoke(channel, value) as Promise<T>
    },
    send(channel: DesktopIpcChannel, value?: unknown): void {
      ipcRenderer.send(channel, value)
    },
    subscribe<T>(
      channel: DesktopIpcChannel,
      listener: (value: T) => void,
    ): () => void {
      const handler = (_event: Electron.IpcRendererEvent, value: T) =>
        listener(value)
      ipcRenderer.on(channel, handler)
      return () => ipcRenderer.removeListener(channel, handler)
    },
  }
}
