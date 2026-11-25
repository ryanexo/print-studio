import type { PrintLimits, ServiceLimits } from '@printstack/print-protocol'

import { app, dialog } from 'electron'
import { join } from 'node:path'

import { createJobQueue } from '@/main/core/queue'

import { createIpcManager } from './interaction/ipc-manager'
import { createNotificationManager } from './interaction/notification-manager'
import { createWindowManager } from './interaction/window-manager'
import { registerDesktopIpc } from './ipc'
import { manageConnection } from './services/connection'
import { createDiagnosticLog } from './services/diagnostics'
import { createElectronExecutor } from './services/executor'
import { createPairingApproval } from './services/pairing-approval'
import { createPrinterSelection } from './services/printer-selection'
import { createConfigStore } from './storage/config'
import { openJobRepository } from './storage/jobs'
import { openTrustStore } from './storage/trust'
import { createConnectionServer } from './transport/server'
import { createDesktopWindow } from './window'

/** 桌面应用启动时的队列和连接服务资源限制。 */
interface ClientRuntimeOptions {
  limits?: {
    print?: Partial<PrintLimits>
    service?: Partial<Omit<ServiceLimits, 'print'>>
  }
}

/** 装配宿主窗口、打印队列与本机通信服务。 */
async function start(options: ClientRuntimeOptions = {}): Promise<void> {
  const root = app.getAppPath()
  const mainFile = join(root, 'dist', 'ui', 'index.html')
  const userData = app.getPath('userData')
  const windows = createWindowManager(root)
  const ipc = createIpcManager()
  const notifications = createNotificationManager()
  const desktop = createDesktopWindow(
    root,
    mainFile,
    () => pairingApproval.cancelAll(),
    windows,
    ipc,
  )
  const diagnostics = createDiagnosticLog()
  const executor = createElectronExecutor(
    join(root, 'dist', 'ui', 'render.html'),
    (error) => {
      diagnostics.record(`读取默认打印机失败：${String(error)}`)
      console.error(error)
    },
    windows,
  )
  const printerSelection = createPrinterSelection({
    activate: desktop.focus,
    listPrinters: executor.listPrinters,
    publish(request) {
      desktop.publish('printers:selection', request)
    },
  })
  const pairingApproval = createPairingApproval({
    activate: desktop.focus,
    publish(request) {
      desktop.publish('pairing:approval', request)
    },
  })
  const repository = openJobRepository(join(userData, 'jobs.sqlite'))
  const trust = openTrustStore(join(userData, 'trust.sqlite'))
  const configStore = createConfigStore(join(userData, 'connection.json'))
  const queue = createJobQueue(repository, executor, {
    limits: options.limits?.print,
    onError(error) {
      diagnostics.record(`队列错误：${String(error)}`)
      console.error(error)
    },
  })

  /** 在宿主窗口确认网页来源和账号标识。 */
  async function approve(
    { account, origin }: { account: string; origin: string },
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!desktop.isAvailable()) {
      return false
    }
    return pairingApproval.approve({ account, origin }, signal)
  }

  async function closeStorage(): Promise<void> {
    await queue.stop()
    repository.close()
    trust.close()
  }

  const connection = await manageConnection({
    configStore,
    create: (config) =>
      createConnectionServer({
        approve,
        config,
        executor,
        limits: options.limits?.service,
        log: diagnostics.record,
        printerSelection,
        queue,
        trust,
        version: app.getVersion(),
      }),
    log: diagnostics.record,
  }).catch(async (error: unknown) => {
    await closeStorage()
    throw error
  })

  registerDesktopIpc({
    connection,
    desktop,
    diagnostics,
    executor,
    getWindow: desktop.get,
    ipc,
    mainFile,
    notifications,
    pairingApproval,
    printerSelection,
    queue,
    windows,
  })
  app.on('activate', () => {
    if (!desktop.isAvailable()) {
      desktop.open()
    }
  })
  app.on('second-instance', desktop.focus)
  app.once('will-quit', () => {
    notifications.closeAll()
    ipc.dispose()
  })
  let closing = false
  app.on('before-quit', (event) => {
    if (closing) {
      return
    }
    event.preventDefault()
    if (desktop.isAvailable() && !desktop.isCloseConfirmed()) {
      desktop.requestClose()
      return
    }
    closing = true
    pairingApproval.cancelAll()
    void connection
      .close()
      .catch((error: unknown) => console.error(error))
      .then(closeStorage)
      .then(() => app.quit())
      .catch((error: unknown) => {
        console.error(error)
        app.exit(1)
      })
  })
  desktop.open()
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
