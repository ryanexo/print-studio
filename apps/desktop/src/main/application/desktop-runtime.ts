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
import { createClientDataActions } from '../services/client-data'
import { createGeneralPreferences } from '../services/general-preferences'
import { createPreferenceService } from '../services/preferences'
import { createLoginItem } from './login-item'

/** 注册工作区及其窗口、偏好和通知资源。 */
export function registerDesktopServices(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
  events: RuntimeEvents,
): void {
  const { requestQuit, root, storageDirectory, userData } = environment
  services.register(
    'diagnostics',
    [],
    () => createDiagnosticLog(join(userData, 'logs')),
    (diagnostics) => {
      // 清理顺序的最后一步，此刻其余服务已释放，补记退出锚点。
      diagnostics.record({ domain: 'app', level: 'info', message: '应用退出' })
    },
  )
  services.register(
    'windows',
    ['diagnostics'],
    ({ diagnostics }) => {
      const windows = createWindowManager(root, environment.developmentOrigin)
      let jobsChangedTimer: ReturnType<typeof setTimeout> | undefined
      /** 在固定窗口内合并通知；持续流量不会推迟下次刷新。 */
      function jobsChanged(): void {
        jobsChangedTimer ??= setTimeout(publishJobsChanged, 100)
      }
      /** 通知工作区重新读取队列状态。 */
      function publishJobsChanged(): void {
        jobsChangedTimer = undefined
        try {
          windows.broadcast('jobs:changed', undefined)
        } catch (error) {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'app',
            level: 'error',
            message: '任务变更通知失败',
          })
          console.error(error)
        }
      }
      events.on('jobsChanged', jobsChanged)
      return {
        ...windows,
        dispose() {
          events.off('jobsChanged', jobsChanged)
          clearTimeout(jobsChangedTimer)
          return windows.dispose()
        },
      }
    },
    (windows) => windows.dispose(),
  )
  services.register(
    'settingsStore',
    [],
    () => openSettingsStore(storageDirectory, userData),
    (store) => store.close(),
  )
  services.register(
    'preferences',
    ['diagnostics', 'settingsStore', 'windows'],
    ({ diagnostics, settingsStore, windows }) =>
      createPreferenceService({
        onError(error) {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'app',
            level: 'error',
            message: '主题通知失败',
          })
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
        iconPath: join(root, 'dist', 'icon.png'),
        quit: requestQuit,
      }),
    (tray) => tray.dispose(),
  )
  services.register(
    'generalPreferences',
    ['diagnostics', 'preferences', 'tray'],
    ({ diagnostics, preferences, tray }) => {
      return createGeneralPreferences({
        logging: diagnostics,
        login: createLoginItem(
          app,
          process.platform,
          environment.portableExecutable,
        ),
        onError(message, error) {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'app',
            level: 'error',
            message,
          })
          console.error(error)
        },
        onJobRetentionChanged: () => events.emit('jobRetentionChanged'),
        store: preferences,
        tray,
      })
    },
  )
  services.register(
    'desktop',
    ['preferences', 'tray', 'windows'],
    ({ preferences, tray, windows }) => {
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
        preferences.closeBehavior,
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
  environment: RuntimeEnvironment,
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
      'update',
      'windows',
    ],
    async (dependencies) => {
      const { desktop, diagnostics, preferences, printPreview, queue } =
        dependencies
      const data = createClientDataActions({
        clearHistory: queue.clearHistory,
        hasUnfinishedJobs: queue.hasUnfinishedJobs,
        reset(restart) {
          if (!environment.requestReset) {
            throw new Error('当前运行环境不支持重置')
          }
          const directories = new Set([
            diagnostics.settings().directory,
            join(environment.userData, 'logs'),
            ...preferences.logDirectories(),
          ])
          environment.requestReset({
            clearLogs() {
              for (const directory of directories) {
                diagnostics.clear(directory)
              }
            },
            restart,
          })
          void queue.stop()
        },
      })
      registerDesktopIpc({ ...dependencies, data })
      try {
        await desktop.open(signal)
        diagnostics.record({
          details: { version: environment.version },
          domain: 'app',
          level: 'info',
          message: '应用启动',
        })
        printPreview.workspaceReady()
      } catch (error) {
        if (!signal.aborted || error !== signal.reason) {
          throw error
        }
      }
    },
  )
}
