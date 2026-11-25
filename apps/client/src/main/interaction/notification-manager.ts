import { Notification } from 'electron'

/** 管理系统通知及其关闭后的引用。 */
export function createNotificationManager() {
  const active = new Set<Notification>()
  return {
    closeAll(): void {
      for (const notification of active) {
        notification.close()
      }
      active.clear()
    },
    show(options: { body: string; title: string }): void {
      if (!Notification.isSupported()) {
        throw new Error('System notifications are unavailable')
      }
      const notification = new Notification(options)
      active.add(notification)
      notification.on('close', () => active.delete(notification))
      notification.on('failed', () => active.delete(notification))
      try {
        notification.show()
      } catch (error) {
        active.delete(notification)
        throw error
      }
    },
  }
}
