import { join } from 'node:path'

import type { ElectronPreparedPrint } from '../infrastructure/executor/electron-executor'
import type {
  ClientRuntimeOptions,
  ClientServices,
  RuntimeEnvironment,
  RuntimeEvents,
} from './runtime-services'
import type { ServiceContainer } from './service-container'

import { DAY_MS } from '../../shared/preferences'
import { createJobQueue } from '../core/queue'
import { createElectronExecutor } from '../infrastructure/executor/electron-executor'
import { storageNames } from '../infrastructure/storage/data-layout'
import { openJobStore } from '../infrastructure/storage/job-store'
import { openTrustStore } from '../infrastructure/storage/trust'
import {
  probeListener,
  probeListenerBinding,
} from '../infrastructure/transport/probe'
import { createConnectionServer } from '../infrastructure/transport/server'
import { createGeneratedTlsStorage } from '../infrastructure/transport/tls-certificate'
import { createPrintPreview } from '../interaction/print-preview'
import { manageConnection } from '../services/connection'
import { createPairingApproval } from '../services/pairing-approval'
import { createPairingCodeService } from '../services/pairing-code'
import { createPrinterSelection } from '../services/printer-selection'
import { createPrinterSettings } from '../services/printer-settings'
import { registerUpdateService } from './update-runtime'

/** 将连接快照失效通知送到工作区，通知失败不改变业务结果。 */
function notifyServerChanged({
  diagnostics,
  windows,
}: Pick<ClientServices, 'diagnostics' | 'windows'>): void {
  try {
    windows.broadcast('server:changed', undefined)
  } catch (error) {
    diagnostics.record({
      details: { reason: String(error) },
      domain: 'service',
      level: 'error',
      message: '连接状态通知失败',
    })
  }
}

/** 注册打印执行、任务队列及本机通信服务。 */
export function registerPrintingServices(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
  options: ClientRuntimeOptions,
  events: RuntimeEvents,
): void {
  const { root, storageDirectory } = environment

  /** 在入队和排版时使用同一个页数上限来源。 */
  function activeMaxPages(preferences: ClientServices['preferences']): number {
    return (
      options.limits?.print?.maxPages ?? preferences.printPreferences().maxPages
    )
  }

  services.register('printPreview', ['ipc', 'windows'], ({ ipc, windows }) => {
    const preview = createPrintPreview<ElectronPreparedPrint>(windows)
    preview.register(ipc)
    return preview
  })
  services.register(
    'executor',
    ['diagnostics', 'preferences', 'printPreview', 'windows'],
    ({ diagnostics, preferences, printPreview, windows }) => {
      const executor = createElectronExecutor(
        join(root, 'dist', 'ui', 'windows', 'render.html'),
        (error) => {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'print',
            level: 'error',
            message: '读取默认打印机失败',
          })
          console.error(error)
        },
        windows,
        {
          preview: printPreview.review,
          readMaxPages: () => activeMaxPages(preferences),
          readTiming: preferences.printPreferences,
          uiDirectory: join(root, 'dist', 'ui'),
        },
      )
      printPreview.configure(executor)
      return executor
    },
    (executor) => executor.dispose(),
  )
  services.register(
    'printerSettings',
    ['diagnostics', 'executor', 'settingsStore'],
    async ({ diagnostics, executor, settingsStore }) => {
      const printerSettings = createPrinterSettings({
        listPrinters: executor.listPrinters,
        store: settingsStore.printers,
      })
      try {
        await printerSettings.initialize()
      } catch (error) {
        diagnostics.record({
          details: { reason: String(error) },
          domain: 'print',
          level: 'error',
          message: '初始化客户端默认打印机失败',
        })
        console.error(error)
      }
      return printerSettings
    },
  )
  services.register(
    'printerSelection',
    ['desktop', 'printerSettings'],
    ({ desktop, printerSettings }) =>
      createPrinterSelection({
        activate: desktop.focusForAttention,
        listPrinters: () => printerSettings.listPrinters(true),
        publish(request) {
          desktop.publish('printers:selection', request)
        },
      }),
  )
  services.register(
    'pairingApproval',
    ['desktop'],
    ({ desktop }) => {
      const approval = createPairingApproval({
        activate: desktop.focusForAttention,
        publish(request) {
          desktop.publish('pairing:approval', request)
        },
      })
      const onWorkspaceClosed = () => approval.cancelAll('workspace-closed')
      events.on('workspaceClosed', onWorkspaceClosed)
      return {
        ...approval,
        cancelAll() {
          events.off('workspaceClosed', onWorkspaceClosed)
          approval.cancelAll()
        },
      }
    },
    (approval) => approval.cancelAll(),
  )
  services.register(
    'pairingCode',
    ['diagnostics', 'windows'],
    (dependencies) =>
      createPairingCodeService(Date.now, () =>
        notifyServerChanged(dependencies),
      ),
    (pairingCode) => pairingCode.dispose(),
  )
  services.register(
    'jobStore',
    ['diagnostics'],
    ({ diagnostics }) =>
      openJobStore(join(storageDirectory, storageNames.jobs), {
        onError(error) {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'print',
            level: 'error',
            message: '任务存储错误',
          })
          console.error(error)
        },
      }),
    (jobStore) => jobStore.close(),
  )
  services.register(
    'trust',
    [],
    () => openTrustStore(join(storageDirectory, storageNames.trust)),
    (trust) => trust.close(),
  )
  services.register(
    'queue',
    ['diagnostics', 'executor', 'jobStore', 'preferences', 'printerSettings'],
    ({ diagnostics, executor, jobStore, preferences, printerSettings }) => {
      const queue = createJobQueue(jobStore, executor, {
        historyTtlMs: () => preferences.jobRetentionDays() * DAY_MS,
        limits: options.limits?.print,
        onChange(owner) {
          events.emit('jobsChanged', owner)
        },
        onError(error) {
          diagnostics.record({
            details: { reason: String(error) },
            domain: 'print',
            level: 'error',
            message: '队列错误',
          })
          console.error(error)
        },
        onSubmitted: printerSettings.recordSubmission,
        readMaxPages: () => activeMaxPages(preferences),
        retention: options.retention,
        warningPolicy: () => preferences.printPreferences().warningPolicy,
      })
      events.on('jobRetentionChanged', queue.maintainRetention)
      return queue
    },
    (queue) => {
      events.off('jobRetentionChanged', queue.maintainRetention)
      return queue.stop()
    },
  )
  registerUpdateService(services, environment)
  services.register(
    'connection',
    [
      'desktop',
      'diagnostics',
      'pairingApproval',
      'pairingCode',
      'printerSelection',
      'printerSettings',
      'queue',
      'settingsStore',
      'trust',
      'update',
      'windows',
    ],
    async ({
      desktop,
      diagnostics,
      pairingApproval,
      pairingCode,
      printerSelection,
      printerSettings,
      queue,
      settingsStore,
      trust,
      update,
      windows,
    }) => {
      const publishChange = () => notifyServerChanged({ diagnostics, windows })

      const connection = await manageConnection({
        configStore: settingsStore.connection,
        create: (config) =>
          createConnectionServer({
            approve: (request, signal) =>
              desktop.isAvailable()
                ? pairingApproval.approve(request, signal)
                : Promise.resolve('unavailable'),
            config,
            limits: options.limits?.service,
            log: diagnostics.record,
            onChange: publishChange,
            pairingCode,
            printerSettings,
            queue,
            selectPrinter: printerSelection.select,
            trust,
            update: update.bind(),
          }),
        generatedTls: createGeneratedTlsStorage(
          join(storageDirectory, storageNames.tls),
        ),
        log: diagnostics.record,
        onChange: publishChange,
        probe: probeListener,
        probeBinding: probeListenerBinding,
      })
      return connection
    },
    (connection) => connection.close(),
  )
}
