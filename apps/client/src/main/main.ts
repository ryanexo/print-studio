import type { PrintLimits, ServiceLimits } from '@printstack/print-protocol'

import { app, dialog } from 'electron'
import { join } from 'node:path'

import { createJobQueue } from './core/queue'
import { registerDesktopIpc } from './ipc'
import { manageConnection } from './services/connection'
import { createDiagnosticLog } from './services/diagnostics'
import { createElectronExecutor } from './services/executor'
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
  const desktop = createDesktopWindow(root, mainFile)
  const diagnostics = createDiagnosticLog()
  const executor = createElectronExecutor(
    join(root, 'dist', 'ui', 'render.html'),
    (error) => {
      diagnostics.record(`读取默认打印机失败：${String(error)}`)
      console.error(error)
    },
  )
  const printerSelection = createPrinterSelection({
    activate: desktop.focus,
    listPrinters: executor.listPrinters,
    publish(request) {
      desktop.get()?.webContents.send('printers:selection', request)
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
  async function approve({
    account,
    origin,
  }: {
    account: string
    origin: string
  }): Promise<boolean> {
    const window = desktop.get()
    if (!window || window.isDestroyed()) {
      return false
    }
    desktop.focus()
    const result = await dialog.showMessageBox(window, {
      buttons: ['拒绝', '允许连接'],
      cancelId: 0,
      defaultId: 0,
      detail: `网页来源：${origin}\n账号标识：${account || '未提供'}\n\n允许后，此网页可以查看打印机并提交打印任务。`,
      message: '允许此网页平台连接打印客户端？',
      noLink: true,
      type: 'question',
    })
    return result.response === 1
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
    diagnostics,
    executor,
    getWindow: desktop.get,
    mainFile,
    onRecentChanged: desktop.updateMenu,
    printerSelection,
    queue,
  })
  app.on('activate', () => {
    if (!desktop.get()) {
      desktop.open()
    }
  })
  app.on('second-instance', desktop.focus)
  let closing = false
  app.on('before-quit', (event) => {
    if (closing) {
      return
    }
    event.preventDefault()
    closing = true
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
