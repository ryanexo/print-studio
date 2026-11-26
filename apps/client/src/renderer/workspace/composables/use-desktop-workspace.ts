import { parsePrintRequest } from '@printstack/print-protocol'
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
  createSeedDocument,
} from '@printstack/print-studio/core'
import { v7 as uuidv7 } from 'uuid'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import type {
  ConnectionConfig,
  DesktopApi,
  DesktopJob,
  JobAction,
  JobOverrides,
  MenuAction,
  PairingApproval,
  PrinterInfo,
  PrinterSelection,
  PrintPreferences,
  ServerInfo,
} from '@/shared/contracts'
import type {
  InteractionDialogApi,
  InteractionWindowApi,
} from '@/shared/interaction'

import type { WorkspaceRoute } from '../routes'

import { trans } from '../../locales/runtime'
import { createConnectionDraft } from '../connection-draft'
import { createMessageManager } from '../interaction'
import { isListedPrinter, isResubmitAction } from '../job-console'

/** 创建系统打印测试页。 */
function createTestDocument() {
  const document = createSeedDocument()
  document.name = trans('client.printers.testDocument')
  const page = createPage(210, 297, trans('client.printers.testPage'))
  page.elements.push(
    createElement(
      'text',
      {
        height: 20,
        name: trans('client.printers.testPage'),
        props: { fontSize: 18, text: trans('client.printers.testContent') },
        width: 170,
        x: 20,
        y: 25,
      },
      createBuiltinElementRegistry(),
    ),
  )
  document.pages = [page]
  return document
}

/** 协调桌面 IPC 操作及工作区状态。 */
export function useDesktopWorkspace(
  desktop: DesktopApi,
  interaction: {
    dialog: Pick<InteractionDialogApi, 'confirm'>
    message: ReturnType<typeof createMessageManager>
    window: Pick<InteractionWindowApi, 'action'>
  },
) {
  const printers = ref<PrinterInfo[]>([])
  const selectedPrinter = ref('')
  const printerSelection = ref<null | PrinterSelection>(null)
  const pairingApproval = ref<null | PairingApproval>(null)
  const printSettings = ref<PrintPreferences>()
  const jobs = ref<DesktopJob[]>([])
  const jobsBusy = ref(false)
  const jobsUpdatedAt = ref<number>()
  const requestedJobId = ref('')
  const jobsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  const logs = ref<string[]>([])
  const info = ref<ServerInfo>()
  const serviceStatus = ref<'loading' | 'running' | 'unavailable'>('loading')
  const printersStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  const savedConfig = ref<ConnectionConfig>()
  const connectionDraft = ref<ReturnType<typeof createConnectionDraft>>()
  const originInput = ref('')
  const configuring = ref(false)
  const router = useRouter()
  const section = computed(
    () => router.currentRoute.value.name as WorkspaceRoute,
  )
  const error = interaction.message.errorState
  let timer: ReturnType<typeof setTimeout> | undefined

  async function run(action: () => Promise<unknown>): Promise<void> {
    try {
      interaction.message.clearError()
      await action()
    } catch (cause) {
      reportError(cause)
    }
  }

  let refreshVersion = 0
  let refreshError = ''
  let jobsVersion = 0
  let printerVersion = 0
  let selectionVersion = 0
  let approvalVersion = 0
  let serviceTransitions = 0
  let disposed = false

  function reportError(cause: unknown): void {
    interaction.message.setError(
      cause instanceof Error ? cause.message : String(cause),
    )
  }

  function updatePrinterSelection(request: null | PrinterSelection): void {
    selectionVersion++
    printerSelection.value = request
  }

  function updatePairingApproval(request: null | PairingApproval): void {
    approvalVersion++
    pairingApproval.value = request
  }

  async function completePairingApproval(approved: boolean): Promise<void> {
    const request = pairingApproval.value
    if (request) {
      await desktop.completePairingApproval(request.id, approved)
    }
  }

  async function completePrinterSelection(name: null | string): Promise<void> {
    const request = printerSelection.value
    if (request) {
      await desktop.completePrinterSelection(request.id, name)
    }
  }

  async function refresh(): Promise<void> {
    if (disposed || serviceTransitions > 0) {
      return
    }
    const version = ++refreshVersion
    const [nextInfo, jobReadOk] = await Promise.all([
      desktop.serverInfo().then(
        (value) => {
          return { status: 'fulfilled' as const, value }
        },
        (reason: unknown) => {
          return { reason, status: 'rejected' as const }
        },
      ),
      refreshJobs(),
    ])
    if (disposed || version !== refreshVersion) {
      return
    }
    if (nextInfo.status === 'fulfilled') {
      info.value = nextInfo.value
      serviceStatus.value = 'running'
      if (!savedConfig.value) {
        setConfig(nextInfo.value.config)
      }
    } else {
      info.value = undefined
      serviceStatus.value = 'unavailable'
      reportError(nextInfo.reason)
      refreshError = error.value
    }
    if (jobReadOk && nextInfo.status === 'fulfilled') {
      if (refreshError && error.value === refreshError) {
        interaction.message.clearError()
      }
      refreshError = ''
    }
  }

  /** 只更新任务快照，保留工作区其余状态。 */
  async function refreshJobs(): Promise<boolean> {
    if (disposed) {
      return false
    }
    const version = ++jobsVersion
    try {
      const result = await desktop.listJobs()
      if (disposed || version !== jobsVersion) {
        return false
      }
      jobs.value = result
      jobsUpdatedAt.value = Date.now()
      jobsStatus.value = 'ready'
      return true
    } catch {
      if (!disposed && version === jobsVersion) {
        jobsStatus.value = 'unavailable'
      }
      return false
    }
  }

  /** 批量执行当前动作，危险操作统一确认并汇报部分失败。 */
  async function actOnJobs(
    action: JobAction,
    targets: readonly DesktopJob[],
    overrides?: JobOverrides,
  ): Promise<void> {
    if (!targets.length || jobsBusy.value) {
      return
    }
    jobsBusy.value = true
    try {
      if (['cancel', 'remove', 'reprint', 'retry'].includes(action)) {
        const unknown = targets.some((job) => job.status === 'unknown')
        let messageKey = `client.jobs.confirm.${action}`
        if (unknown && action === 'remove') {
          messageKey = 'client.jobs.unknownRemoveMessage'
        }
        if (unknown && action === 'retry') {
          messageKey = 'client.jobs.confirmUnknown'
        }
        const confirmed = await interaction.dialog.confirm({
          confirmLabel: trans(`client.jobs.actions.${action}`),
          message: trans(messageKey, { count: String(targets.length) }),
          title: trans('client.jobs.confirmTitle', {
            action: trans(`client.jobs.actions.${action}`),
          }),
        })
        if (!confirmed) {
          return
        }
      }
      if (isResubmitAction(action)) {
        let result: PrinterInfo[] | undefined
        try {
          result = await refreshPrinters(true)
        } catch (cause) {
          reportError(cause)
          await interaction.message.warning(
            trans('client.jobs.printersUnavailable'),
          )
          return
        }
        if (!result || printersStatus.value !== 'ready') {
          await interaction.message.warning(
            trans('client.jobs.printersUnavailable'),
          )
          return
        }
      }
      let completed = 0
      let missingPrinters = 0
      for (const job of targets) {
        if (
          isResubmitAction(action) &&
          !isListedPrinter(
            overrides?.printerName ?? job.printerName,
            printers.value,
            printersStatus.value === 'ready',
          )
        ) {
          missingPrinters++
          continue
        }
        try {
          const accepted = await desktop.actOnJob(action, job.id, overrides)
          if (accepted) {
            completed++
          }
        } catch (cause) {
          // 主进程已记录 IPC 错误；批量操作继续处理其余任务。
          console.error(cause)
        }
      }
      await refreshJobs()
      const values = {
        completed: String(completed),
        failed: String(targets.length - completed),
      }
      if (completed === targets.length) {
        await interaction.message.success(
          trans('client.jobs.actionSuccess', values),
        )
      } else if (missingPrinters) {
        await interaction.message.warning(
          trans('client.jobs.actionMissingPrinters', {
            ...values,
            missing: String(missingPrinters),
          }),
        )
      } else {
        await interaction.message.warning(
          trans('client.jobs.actionPartial', values),
        )
      }
    } finally {
      jobsBusy.value = false
    }
  }

  async function refreshPrinters(
    refresh = false,
  ): Promise<PrinterInfo[] | undefined> {
    const version = ++printerVersion
    let result: PrinterInfo[]
    try {
      result = await desktop.listPrinters(refresh)
    } catch (cause) {
      if (disposed || version !== printerVersion) {
        return
      }
      printersStatus.value = 'unavailable'
      throw cause
    }
    if (disposed || version !== printerVersion) {
      return
    }
    printers.value = result
    printersStatus.value = 'ready'
    if (!result.some((printer) => printer.name === selectedPrinter.value)) {
      selectedPrinter.value = ''
    }
    return result
  }

  async function refreshLogs(): Promise<void> {
    logs.value = await desktop.listLogs()
  }

  function setConfig(next: ConnectionConfig): void {
    savedConfig.value = next
    connectionDraft.value = createConnectionDraft(next)
  }

  async function showPrinters(): Promise<void> {
    await router.push({ name: 'printers' })
    await refreshPrinters()
  }

  async function revokeTrust(id: string): Promise<void> {
    await desktop.revokeTrust(id)
    await refresh()
  }

  async function loadPrintSettings(): Promise<void> {
    printSettings.value = await desktop.getPrintPreferences()
  }

  async function savePrintSettings(value: PrintPreferences): Promise<void> {
    printSettings.value = await desktop.setPrintPreferences(value)
    await interaction.message.success(trans('client.printSettings.saved'))
  }

  function scheduleRefresh(): void {
    if (disposed) {
      return
    }
    timer = setTimeout(() => {
      void refresh().finally(scheduleRefresh)
    }, 5000)
  }

  async function closeWindow(): Promise<void> {
    await interaction.window.action('confirm-close')
  }

  async function printTestPage(): Promise<void> {
    if (
      !isListedPrinter(
        selectedPrinter.value,
        printers.value,
        printersStatus.value === 'ready',
      )
    ) {
      throw new Error(trans('client.printers.select'))
    }
    const request = parsePrintRequest({
      copies: 1,
      document: createTestDocument(),
      idempotencyKey: uuidv7(),
      input: {},
      printerName: selectedPrinter.value,
    })
    await desktop.submit(request)
    await router.push({ name: 'jobs' })
    await refresh()
  }

  async function createPairing(): Promise<void> {
    await desktop.createPairing()
    await router.push({ name: 'connection' })
    await refresh()
  }

  function markServiceLoading(): void {
    serviceTransitions++
    refreshVersion++
    info.value = undefined
    serviceStatus.value = 'loading'
  }

  async function finishServiceTransition(): Promise<void> {
    serviceTransitions--
    if (serviceTransitions === 0) {
      await refresh()
    }
  }

  /** 提交转换后的配置并提示保存结果，失败时保留草稿。 */
  async function configure(config: ConnectionConfig): Promise<boolean> {
    if (configuring.value) {
      return false
    }
    configuring.value = true
    markServiceLoading()
    let result: null | ServerInfo
    try {
      result = await desktop.configure(config).catch(() => null)
      if (result) {
        setConfig(result.config)
      }
    } finally {
      try {
        await finishServiceTransition()
      } finally {
        configuring.value = false
      }
    }
    if (result) {
      await interaction.message.success(trans('client.configuration.saved'))
      return true
    }
    return false
  }

  /** 将选择的 TLS 文件路径填入草稿；取消时保持原值。 */
  async function selectTlsFile(
    field: 'certificatePath' | 'keyPath',
  ): Promise<void> {
    const path = await desktop.selectTlsFile()
    if (path && connectionDraft.value) {
      connectionDraft.value[field] = path
    }
  }

  /** 将草稿恢复为最近一次保存的配置。 */
  function resetConnectionDraft(): void {
    if (savedConfig.value) {
      connectionDraft.value = createConnectionDraft(savedConfig.value)
    }
  }

  async function menuAction(action: 'overview' | MenuAction): Promise<void> {
    switch (action) {
      case 'configuration':
        await router.push({ name: 'configuration' })
        break
      case 'connection':
        await router.push({ name: 'connection' })
        await refresh()
        break
      case 'history':
        await router.push({ name: 'history' })
        await refresh()
        break
      case 'jobs':
        await router.push({ name: 'jobs' })
        await refresh()
        break
      case 'logs':
        await router.push({ name: 'logs' })
        await refreshLogs()
        break
      case 'overview':
        await router.push({ name: 'overview' })
        await refresh()
        break
      case 'pairing':
        await createPairing()
        break
      case 'print-settings':
      case 'printers':
        await showPrinters()
        break
      case 'queue':
        await router.push({ name: 'queue' })
        await refresh()
        break
      case 'reconnect':
        markServiceLoading()
        try {
          await desktop.reconnect()
        } finally {
          await finishServiceTransition()
        }
        await router.push({ name: 'connection' })
        break
      case 'test-page':
        await showPrinters()
        await printTestPage()
        break
    }
  }

  const offPrinterSelection = desktop.onPrinterSelection(updatePrinterSelection)
  const offPairingApproval = desktop.onPairingApproval(updatePairingApproval)
  const offJobsChanged = desktop.onJobsChanged(() => void refreshJobs())
  const offServerChanged = desktop.onServerChanged(() => void refresh())
  const initialSelectionVersion = selectionVersion
  void desktop.getPrinterSelection().then((request) => {
    if (!disposed && selectionVersion === initialSelectionVersion) {
      updatePrinterSelection(request)
    }
  }, reportError)
  const initialApprovalVersion = approvalVersion
  void desktop.getPairingApproval().then((request) => {
    if (!disposed && approvalVersion === initialApprovalVersion) {
      updatePairingApproval(request)
    }
  }, reportError)

  onMounted(() => {
    void refresh().finally(scheduleRefresh)
    void run(() => refreshPrinters())
    void run(loadPrintSettings)
  })
  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    offPrinterSelection()
    offPairingApproval()
    offJobsChanged()
    offServerChanged()
  })

  return {
    actOnJobs,
    closeWindow,
    completePairingApproval,
    completePrinterSelection,
    configure,
    configuring,
    connectionDraft,
    createPairing,
    dispatchMenuAction: menuAction,
    error,
    info,
    jobs,
    jobsBusy,
    jobsStatus,
    jobsUpdatedAt,
    loadPrintSettings,
    logs,
    originInput,
    pairingApproval,
    printers,
    printerSelection,
    printersStatus,
    printSettings,
    printTestPage,
    refresh,
    refreshJobs,
    refreshLogs,
    refreshPrinters,
    requestedJobId,
    resetConnectionDraft,
    revokeTrust,
    run,
    savedConfig,
    savePrintSettings,
    section,
    selectedPrinter,
    selectTlsFile,
    serviceStatus,
    showPrinters,
  }
}
