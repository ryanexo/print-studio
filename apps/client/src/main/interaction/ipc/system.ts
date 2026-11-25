import type { createDiagnosticLog } from '../../infrastructure/diagnostics/log'
import type { DesktopIpcScope } from '../ipc-manager'
import type { createNotificationManager } from '../notification-manager'

/** 注册诊断日志查询和系统通知请求。 */
export function registerSystemIpc(
  { handle }: DesktopIpcScope,
  options: {
    diagnostics: Pick<ReturnType<typeof createDiagnosticLog>, 'list'>
    notifications: Pick<ReturnType<typeof createNotificationManager>, 'show'>
  },
): void {
  const { diagnostics } = options
  handle('logs:list', diagnostics.list)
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
