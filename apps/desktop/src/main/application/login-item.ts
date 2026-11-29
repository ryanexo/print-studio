import type { App } from 'electron'

/** 提供常规偏好使用的系统开机自启操作。 */
interface LoginItem {
  /** 读取自启状态。不支持时返回 null。 */
  current(): boolean | null
  /** 修改当前客户端的自启状态。 */
  set(value: boolean): void
}

/** 管理当前客户端的系统开机自启设置。 */
export function createLoginItem(
  app: Pick<App, 'isPackaged' | 'setLoginItemSettings'> & {
    getLoginItemSettings(
      options?: Parameters<App['getLoginItemSettings']>[0],
    ): Pick<ReturnType<App['getLoginItemSettings']>, 'openAtLogin'>
  },
  platform: NodeJS.Platform,
  portableExecutable?: string,
): LoginItem {
  const supported =
    app.isPackaged && (platform === 'win32' || platform === 'darwin')
  // 便携版解包后的 Electron 进程位于临时目录，注册项需指向启动器。
  const options =
    platform === 'win32' && portableExecutable
      ? { path: portableExecutable }
      : {}

  return {
    current(): boolean | null {
      return supported ? app.getLoginItemSettings(options).openAtLogin : null
    },
    set(value: boolean): void {
      if (!supported) {
        throw new Error('当前运行环境不支持开机自启')
      }
      app.setLoginItemSettings({ ...options, openAtLogin: value })
    },
  }
}
