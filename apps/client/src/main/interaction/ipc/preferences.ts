import type { createPreferenceService } from '../../services/preferences'
import type { createIpcManager, DesktopIpcScope } from '../ipc-manager'
import type { createWindowManager } from '../window-manager'

/** 注册工作区偏好和受管窗口主题读取请求。 */
export function registerPreferenceIpc(
  { handle }: DesktopIpcScope,
  options: {
    ipc: Pick<ReturnType<typeof createIpcManager>, 'handlePage'>
    preferences: ReturnType<typeof createPreferenceService>
    windows: Pick<ReturnType<typeof createWindowManager>, 'getPreferenceSender'>
  },
): void {
  options.ipc.handlePage(
    'preference:get-theme',
    (event) =>
      options.windows.getPreferenceSender(event.sender, event.senderFrame),
    () => options.preferences.current(),
  )
  handle('preference:initialize-theme', options.preferences.initialize)
  handle('preference:set-theme', (value) => {
    options.preferences.set(value)
  })
  handle('preference:get-print', options.preferences.printPreferences)
  handle('preference:set-print', (value) => options.preferences.setPrint(value))
}
