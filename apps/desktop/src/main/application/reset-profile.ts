import { app, dialog, session } from 'electron'

import { removeClientData } from '../infrastructure/storage/reset-data'
import { createLoginItem } from './login-item'

/** 清理已关闭的客户端资料，并按需安排重启。 */
export async function resetClientProfile(options: {
  clearLogs(): void
  portableExecutable?: string
  restart: boolean
  userData: string
}): Promise<void> {
  const { clearLogs, portableExecutable, restart, userData } = options
  try {
    const profile = session.defaultSession
    await Promise.all([profile.clearStorageData(), profile.clearCache()])
    await profile.clearAuthCache()
    profile.flushStorageData()
    const login = createLoginItem(app, process.platform, portableExecutable)
    if (login.current()) {
      login.set(false)
      if (login.current()) {
        throw new Error('系统未关闭开机自启')
      }
    }
    clearLogs()
    removeClientData(userData)
    if (restart) {
      app.relaunch(
        portableExecutable ? { execPath: portableExecutable } : undefined,
      )
    }
  } catch (error) {
    dialog.showErrorBox(
      '重置未完成',
      '无法清理全部数据。请检查文件是否被占用或目录是否可写，重新打开客户端后再试。',
    )
    throw error
  }
}
