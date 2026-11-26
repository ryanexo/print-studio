import { shell } from 'electron'

import type { createDiagnosticLog } from '../../infrastructure/diagnostics/log'
import type { createDesktopWindow } from '../desktop-window'
import type { DesktopIpcScope } from '../ipc-manager'
import type { createNotificationManager } from '../notification-manager'

/** 注册诊断日志查询和系统通知请求。 */
export function registerSystemIpc(
  { handle }: DesktopIpcScope,
  options: {
    desktop: Pick<ReturnType<typeof createDesktopWindow>, 'selectLogDirectory'>
    diagnostics: Pick<
      ReturnType<typeof createDiagnosticLog>,
      'list' | 'settings'
    >
    notifications: Pick<ReturnType<typeof createNotificationManager>, 'show'>
  },
): void {
  const { diagnostics } = options
  handle('logs:list', diagnostics.list)
  /** 关闭日志记录后不允许通过 IPC 访问目录操作。 */
  function requireLogging(): string {
    const { directory, enabled } = diagnostics.settings()
    if (!enabled) {
      throw new Error('请先开启日志记录')
    }
    return directory
  }

  handle('logs:select-directory', () => {
    requireLogging()
    return options.desktop.selectLogDirectory()
  })
  handle('logs:open-directory', async () => {
    const directory = requireLogging()
    if (!directory) {
      throw new Error('请先设置日志目录')
    }
    const error = await shell.openPath(directory)
    if (error) {
      throw new Error(error)
    }
  })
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
}
