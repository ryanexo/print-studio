import type { PrintLimits, ServiceLimits } from '@printstack/print-protocol'

import { app, dialog } from 'electron'
import { join } from 'node:path'

import type { JobRetention } from '@/main/core/queue'

import { createJobQueue } from '@/main/core/queue'

import { createServiceContainer } from './application/lifecycle'
import { createIpcManager } from './interaction/ipc-manager'
import { createNotificationManager } from './interaction/notification-manager'
import { createWindowManager } from './interaction/window-manager'
import { registerDesktopIpc } from './ipc'
import { manageConnection } from './services/connection'
import { createDiagnosticLog } from './services/diagnostics'
import { createElectronExecutor } from './services/executor'
import { createPairingApproval } from './services/pairing-approval'
import { createPreferenceService } from './services/preferences'
import { createPrinterSelection } from './services/printer-selection'
import { createConfigStore } from './storage/config'
import { openJobRepository } from './storage/jobs'
import { createPreferenceStore } from './storage/preferences'
import { openTrustStore } from './storage/trust'
import { createConnectionServer } from './transport/server'
import { createDesktopWindow } from './window'

/** 关闭时等待服务停止的最长时间；超时后强制退出，在途提交按启动恢复转为 unknown。 */
const QUIT_FORCE_EXIT_MS = 15_000

/** 桌面应用启动时的队列和连接服务资源限制。 */
interface ClientRuntimeOptions {
  limits?: {
    print?: Partial<PrintLimits>
    service?: Partial<Omit<ServiceLimits, 'print'>>
  }
  /** 终态任务的内容与记录保留策略。 */
  retention?: Partial<JobRetention>
}

/** 桌面应用运行期间持有的服务。 */
interface ClientServices {
  configStore: ReturnType<typeof createConfigStore>
  connection: Awaited<ReturnType<typeof manageConnection>>
  desktop: ReturnType<typeof createDesktopWindow>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  executor: ReturnType<typeof createElectronExecutor>
  ipc: ReturnType<typeof createIpcManager>
  notifications: ReturnType<typeof createNotificationManager>
  pairingApproval: ReturnType<typeof createPairingApproval>
  preferences: ReturnType<typeof createPreferenceService>
  printerSelection: ReturnType<typeof createPrinterSelection>
  queue: ReturnType<typeof createJobQueue>
  repository: ReturnType<typeof openJobRepository>
  trust: ReturnType<typeof openTrustStore>
  windows: ReturnType<typeof createWindowManager>
}

/** 装配宿主窗口、打印队列与本机通信服务。 */
async function start(options: ClientRuntimeOptions = {}): Promise<void> {
  const root = app.getAppPath()
  const mainFile = join(root, 'dist', 'ui', 'windows', 'index.html')
  const userData = app.getPath('userData')
  const services = createServiceContainer<ClientServices>()
  let pairingApprovalService:
    ReturnType<typeof createPairingApproval> | undefined
  let connectionService: ClientServices['connection'] | undefined

  services.register(
    'windows',
    () => createWindowManager(root),
    (windows) => windows.dispose(),
  )
  services.register('diagnostics', () => createDiagnosticLog())
  services.register('preferences', (dependencies) => {
    const windows = dependencies.get('windows')
    const diagnostics = dependencies.get('diagnostics')
    return createPreferenceService({
      onError(error) {
        diagnostics.record(`主题通知失败：${String(error)}`)
        console.error(error)
      },
      publish(theme) {
        windows.broadcast('preference:theme-changed', theme)
      },
      store: createPreferenceStore(join(userData, 'preferences.json')),
    })
  })
  services.register(
    'ipc',
    () => createIpcManager(),
    (ipc) => ipc.dispose(),
  )
  services.register(
    'notifications',
    () => createNotificationManager(),
    (notifications) => notifications.closeAll(),
  )
  services.register(
    'desktop',
    (dependencies) => {
      return createDesktopWindow(
        root,
        mainFile,
        () => {
          pairingApprovalService?.cancelAll()
          app.quit()
        },
        dependencies.get('windows'),
        dependencies.get('ipc'),
      )
    },
    (desktop) => desktop.dispose(),
  )
  services.register(
    'executor',
    (dependencies) => {
      const diagnostics = dependencies.get('diagnostics')
      const preferences = dependencies.get('preferences')
      const print = preferences.printPreferences()
      return createElectronExecutor(
        join(root, 'dist', 'ui', 'windows', 'render.html'),
        (error) => {
          diagnostics.record(`读取默认打印机失败：${String(error)}`)
          console.error(error)
        },
        dependencies.get('windows'),
        {
          renderTimeoutMs: print.renderTimeoutMs,
          submitTimeoutMs: print.submitTimeoutMs,
          uiDirectory: join(root, 'dist', 'ui'),
        },
      )
    },
    (executor) => executor.dispose(),
  )
  services.register('printerSelection', (dependencies) => {
    const desktop = dependencies.get('desktop')
    return createPrinterSelection({
      activate: desktop.focus,
      listPrinters: dependencies.get('executor').listPrinters,
      publish(request) {
        desktop.publish('printers:selection', request)
      },
    })
  })
  services.register(
    'pairingApproval',
    (dependencies) => {
      const desktop = dependencies.get('desktop')
      pairingApprovalService = createPairingApproval({
        activate: desktop.focus,
        publish(request) {
          desktop.publish('pairing:approval', request)
        },
      })
      return pairingApprovalService
    },
    (approval) => {
      approval.cancelAll()
      pairingApprovalService = undefined
    },
  )
  services.register(
    'repository',
    () => openJobRepository(join(userData, 'jobs.sqlite')),
    (repository) => repository.close(),
  )
  services.register(
    'trust',
    () => openTrustStore(join(userData, 'trust.sqlite')),
    (trust) => trust.close(),
  )
  services.register('configStore', () =>
    createConfigStore(join(userData, 'connection.json')),
  )
  services.register(
    'queue',
    (dependencies) => {
      const diagnostics = dependencies.get('diagnostics')
      const preferences = dependencies.get('preferences')
      return createJobQueue(
        dependencies.get('repository'),
        dependencies.get('executor'),
        {
          limits: options.limits?.print,
          onChange(owner) {
            connectionService?.publishJobsChanged(owner)
            dependencies.get('windows').broadcast('jobs:changed', undefined)
          },
          onError(error) {
            diagnostics.record(`队列错误：${String(error)}`)
            console.error(error)
          },
          retention: options.retention,
          warningPolicy: preferences.printPreferences().warningPolicy,
        },
      )
    },
    (queue) => queue.stop(),
  )
  services.register(
    'connection',
    async (dependencies) => {
      const desktop = dependencies.get('desktop')
      const diagnostics = dependencies.get('diagnostics')
      const pairingApproval = dependencies.get('pairingApproval')
      connectionService = await manageConnection({
        configStore: dependencies.get('configStore'),
        create: (config) =>
          createConnectionServer({
            approve: ({ account, origin }, signal) => {
              if (!desktop.isAvailable()) {
                return Promise.resolve(false)
              }
              return pairingApproval.approve({ account, origin }, signal)
            },
            config,
            executor: dependencies.get('executor'),
            limits: options.limits?.service,
            log: diagnostics.record,
            printerSelection: dependencies.get('printerSelection'),
            queue: dependencies.get('queue'),
            trust: dependencies.get('trust'),
            version: app.getVersion(),
          }),
        log: diagnostics.record,
        onChange() {
          try {
            dependencies.get('windows').broadcast('server:changed', undefined)
          } catch (error) {
            diagnostics.record(`连接状态通知失败：${String(error)}`)
            console.error(error)
          }
        },
      })
      return connectionService
    },
    (connection) => {
      connectionService = undefined
      return connection.close()
    },
  )

  await services.start()
  const desktop = services.get('desktop')
  const ipc = services.get('ipc')
  const pairingApproval = services.get('pairingApproval')

  try {
    registerDesktopIpc({
      connection: services.get('connection'),
      desktop,
      diagnostics: services.get('diagnostics'),
      executor: services.get('executor'),
      getWindow: desktop.get,
      ipc,
      mainFile,
      notifications: services.get('notifications'),
      pairingApproval,
      preferences: services.get('preferences'),
      printerSelection: services.get('printerSelection'),
      queue: services.get('queue'),
      windows: services.get('windows'),
    })
    desktop.open()
  } catch (error) {
    try {
      await services.close()
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], '客户端启动和清理失败', {
        cause: cleanupError,
      })
    }
    throw error
  }
  let quitState: 'closing' | 'idle' | 'ready' = 'idle'
  app.on('activate', () => {
    if (quitState === 'idle' && !desktop.isAvailable()) {
      desktop.open()
    }
  })
  app.on('second-instance', () => {
    if (quitState === 'idle') {
      desktop.focus()
    }
  })
  app.on('before-quit', (event) => {
    if (quitState === 'ready') {
      return
    }
    event.preventDefault()
    if (quitState === 'closing') {
      return
    }
    if (desktop.isAvailable() && !desktop.isCloseConfirmed()) {
      desktop.requestClose()
      return
    }
    quitState = 'closing'
    // 队列停止最多等待其宽限期；超时后强制退出，避免在途任务拖住整个应用。
    const forceExit = setTimeout(() => app.exit(1), QUIT_FORCE_EXIT_MS)
    void services
      .close()
      .then(() => {
        clearTimeout(forceExit)
        quitState = 'ready'
        app.quit()
      })
      .catch((error: unknown) => {
        console.error(error)
        app.exit(1)
      })
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('window-all-closed', () => app.quit())
  void app
    .whenReady()
    .then(() => start())
    .catch((error: unknown) => {
      dialog.showErrorBox('Print Studio', String(error))
      app.quit()
    })
}
