import { join } from 'node:path'

import type {
  ClientServices,
  RuntimeEnvironment,
  RuntimeEvents,
} from './runtime-services'
import type { ServiceContainer } from './service-container'

import { createDiagnosticLog } from '../infrastructure/diagnostics/log'
import { createPreferenceStore } from '../infrastructure/storage/preferences'
import { createDesktopWindow } from '../interaction/desktop-window'
import { registerDesktopIpc } from '../interaction/ipc'
import { createIpcManager } from '../interaction/ipc-manager'
import { createNotificationManager } from '../interaction/notification-manager'
import { createWindowManager } from '../interaction/window-manager'
import { createPreferenceService } from '../services/preferences'

/** 注册工作区及其窗口、偏好和通知资源。 */
export function registerDesktopServices(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
  mainFile: string,
  events: RuntimeEvents,
): void {
  const { requestQuit, root, userData } = environment
  services.register('diagnostics', [], () => createDiagnosticLog())
  services.register(
    'windows',
    ['diagnostics'],
    ({ diagnostics }) => {
      const windows = createWindowManager(root)
      /** 通知工作区重新读取队列状态。 */
      function jobsChanged(): void {
        try {
          windows.broadcast('jobs:changed', undefined)
        } catch (error) {
          diagnostics.record(`任务变更通知失败：${String(error)}`)
          console.error(error)
        }
      }
      events.on('jobsChanged', jobsChanged)
      return {
        ...windows,
        dispose() {
          events.off('jobsChanged', jobsChanged)
          return windows.dispose()
        },
      }
    },
    (windows) => windows.dispose(),
  )
  services.register(
    'preferences',
    ['diagnostics', 'windows'],
    ({ diagnostics, windows }) =>
      createPreferenceService({
        onError(error) {
          diagnostics.record(`主题通知失败：${String(error)}`)
          console.error(error)
        },
        publish(theme) {
          windows.broadcast('preference:theme-changed', theme)
        },
        store: createPreferenceStore(join(userData, 'preferences.json')),
      }),
  )
  services.register(
    'notifications',
    [],
    () => createNotificationManager(),
    (notifications) => notifications.closeAll(),
  )
  services.register(
    'desktop',
    ['windows'],
    ({ windows }) =>
      createDesktopWindow(
        root,
        mainFile,
        () => {
          try {
            events.emit('workspaceClosed')
          } finally {
            requestQuit()
          }
        },
        windows,
      ),
    (desktop) => desktop.dispose(),
  )
}

/** 在业务服务就绪后绑定所有桌面 IPC 并加载首屏。 */
export function registerWorkspace(
  services: ServiceContainer<ClientServices>,
  mainFile: string,
  signal: AbortSignal,
): void {
  services.register('ipc', [], createIpcManager, (ipc) => ipc.dispose())
  services.register(
    'workspace',
    [
      'connection',
      'desktop',
      'diagnostics',
      'executor',
      'ipc',
      'notifications',
      'pairingApproval',
      'preferences',
      'printerSelection',
      'queue',
      'windows',
    ],
    async (dependencies) => {
      const { desktop } = dependencies
      registerDesktopIpc({ ...dependencies, mainFile })
      try {
        await desktop.open(signal)
      } catch (error) {
        if (!signal.aborted || error !== signal.reason) {
          throw error
        }
      }
    },
  )
}
