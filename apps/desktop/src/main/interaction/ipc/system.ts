import { shell } from 'electron'

import type { createDiagnosticLog } from '@/main/infrastructure/diagnostics/log'
import type { createClientDataActions } from '@/main/services/client-data'

import type { createDesktopWindow } from '../desktop-window'
import type { DesktopIpcScope } from '../ipc-manager'
import type { createNotificationManager } from '../notification-manager'

/** 注册诊断日志查询和系统通知请求。 */
export function registerSystemIpc(
  { handle }: DesktopIpcScope,
  options: {
    data: Pick<ReturnType<typeof createClientDataActions>, 'reset'>
    desktop: Pick<ReturnType<typeof createDesktopWindow>, 'selectLogDirectory'>
    diagnostics: Pick<
      ReturnType<typeof createDiagnosticLog>,
      'clear' | 'list' | 'settings'
    >
    notifications: Pick<ReturnType<typeof createNotificationManager>, 'show'>
  },
): void {
  const { diagnostics } = options
  handle('system:reset-data', options.data.reset)
  handle('logs:clear', () => {
    try {
      diagnostics.clear()
    } catch (error) {
      console.error('清理诊断日志失败', error)
      throw new Error('无法清理全部诊断日志', { cause: error })
    }
  })
  handle('logs:list', (date) => {
    if (date !== undefined && typeof date !== 'string') {
      throw new Error('日志日期必须是字符串')
    }
    return diagnostics.list(date)
  })
  /** 选择或打开日志目录前，确认日志记录已启用。 */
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
