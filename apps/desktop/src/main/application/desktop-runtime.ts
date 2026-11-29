import { app } from 'electron'
import { join } from 'node:path'

import type {
  ClientServices,
  RuntimeEnvironment,
  RuntimeEvents,
} from './runtime-services'
import type { ServiceContainer } from './service-container'

import { createDiagnosticLog } from '../infrastructure/diagnostics/log'
import { openSettingsStore } from '../infrastructure/storage/settings'
import { createDesktopWindow } from '../interaction/desktop-window'
import { registerDesktopIpc } from '../interaction/ipc'
import { createNotificationManager } from '../interaction/notification-manager'
import { createDesktopTray } from '../interaction/tray'
import { createWindowManager } from '../interaction/window-manager'
import { createGeneralPreferences } from '../services/general-preferences'
import { createPreferenceService } from '../services/preferences'

/** 注册工作区及其窗口、偏好和通知资源。 */
export function registerDesktopServices(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
  events: RuntimeEvents,
): void {
  const { requestQuit, root, userData } = environment
  services.register('diagnostics', [], () =>
    createDiagnosticLog(join(userData, 'logs')),
  )
  services.register(
    'windows',
    ['diagnostics'],
    ({ diagnostics }) => {
      const windows = createWindowManager(root, environment.developmentOrigin)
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
    'settingsStore',
    [],
    () => openSettingsStore(userData),
    (store) => store.close(),
  )
  services.register(
    'preferences',
    ['diagnostics', 'settingsStore', 'windows'],
    ({ diagnostics, settingsStore, windows }) =>
      createPreferenceService({
        onError(error) {
          diagnostics.record(`主题通知失败：${String(error)}`)
          console.error(error)
        },
        publish(theme) {
          windows.broadcast('preference:theme-changed', theme)
        },
        store: settingsStore.preferences,
      }),
  )
  services.register(
    'notifications',
    [],
    () => createNotificationManager(),
    (notifications) => notifications.closeAll(),
  )
  let focusWorkspace: (() => void) | undefined
  services.register(
    'tray',
    [],
    () =>
      createDesktopTray({
        focus: () => focusWorkspace?.(),
        quit: requestQuit,
      }),
    (tray) => tray.dispose(),
  )
  services.register(
    'generalPreferences',
    ['diagnostics', 'preferences', 'tray'],
    ({ diagnostics, preferences, tray }) => {
      const loginSupported =
        app.isPackaged &&
        (process.platform === 'win32' || process.platform === 'darwin')
      return createGeneralPreferences({
        logging: diagnostics,
        login: {
          current: () =>
            loginSupported ? app.getLoginItemSettings().openAtLogin : null,
          set(value) {
            if (!loginSupported) {
              throw new Error('当前运行环境不支持开机自启')
            }
            app.setLoginItemSettings({ openAtLogin: value })
          },
        },
        onError(message, error) {
          diagnostics.record(`${message}：${String(error)}`)
          console.error(error)
        },
        store: preferences,
        tray,
      })
    },
  )
  services.register(
    'desktop',
    ['tray', 'windows'],
    ({ tray, windows }) => {
      const desktop = createDesktopWindow(
        root,
        () => {
          try {
            events.emit('workspaceClosed')
          } finally {
            requestQuit()
          }
        },
        windows,
        tray.enabled,
      )
      focusWorkspace = desktop.focus
      return desktop
    },
    (desktop) => {
      focusWorkspace = undefined
      desktop.dispose()
    },
  )
}

/** 在业务服务就绪后绑定所有桌面 IPC 并加载首屏。 */
export function registerWorkspace(
  services: ServiceContainer<ClientServices>,
  signal: AbortSignal,
): void {
  services.register(
    'workspace',
    [
      'connection',
      'desktop',
      'diagnostics',
      'generalPreferences',
      'ipc',
      'notifications',
      'pairingApproval',
      'preferences',
      'printerSelection',
      'printerSettings',
      'printPreview',
      'queue',
      'windows',
    ],
    async (dependencies) => {
      const { desktop, printPreview } = dependencies
      registerDesktopIpc(dependencies)
      try {
        await desktop.open(signal)
        printPreview.workspaceReady()
      } catch (error) {
        if (!signal.aborted || error !== signal.reason) {
          throw error
        }
      }
    },
  )
}
