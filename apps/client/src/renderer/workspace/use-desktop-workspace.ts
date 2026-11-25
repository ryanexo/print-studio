import { parsePrintRequest } from '@printstack/print-protocol'
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
  createSeedDocument,
} from '@printstack/print-studio/core'
import { onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  ConnectionConfig,
  DesktopApi,
  MenuAction,
  PairingApproval,
  PrinterInfo,
  PrinterSelection,
  PrintJob,
  ServerInfo,
} from '../../shared/contracts'
import type { InteractionWindowApi } from '../../shared/interaction'

import { trans } from '../locales/runtime'
import { createMessageManager } from './interaction'

type Section =
  | 'configuration'
  | 'connection'
  | 'history'
  | 'jobs'
  | 'logs'
  | 'overview'
  | 'printers'
  | 'queue'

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
    message: ReturnType<typeof createMessageManager>
    window: Pick<InteractionWindowApi, 'action'>
  },
) {
  const printers = ref<PrinterInfo[]>([])
  const selectedPrinter = ref('')
  const printerSelection = ref<null | PrinterSelection>(null)
  const pairingApproval = ref<null | PairingApproval>(null)
  const jobs = ref<PrintJob[]>([])
  const jobsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  const logs = ref<string[]>([])
  const info = ref<ServerInfo>()
  const serviceStatus = ref<'loading' | 'running' | 'unavailable'>('loading')
  const printersStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  const config = ref<ConnectionConfig>()
  const allowedOrigins = ref('')
  const section = ref<Section>('overview')
  const error = interaction.message.errorState
  let timer: ReturnType<typeof setTimeout> | undefined

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      interaction.message.clearError()
      await action()
    } catch (cause) {
      reportError(cause)
    }
  }

  let refreshVersion = 0
  let refreshError = ''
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
    const [nextInfo, nextJobs] = await Promise.allSettled([
      desktop.serverInfo(),
      desktop.listJobs(),
    ])
    if (disposed || version !== refreshVersion) {
      return
    }
    if (nextJobs.status === 'fulfilled') {
      jobs.value = nextJobs.value
      jobsStatus.value = 'ready'
    } else {
      jobsStatus.value = 'unavailable'
      reportError(nextJobs.reason)
      refreshError = error.value
    }
    if (nextInfo.status === 'fulfilled') {
      info.value = nextInfo.value
      serviceStatus.value = 'running'
      if (!config.value) {
        setConfig(nextInfo.value.config)
      }
    } else {
      info.value = undefined
      serviceStatus.value = 'unavailable'
      reportError(nextInfo.reason)
      refreshError = error.value
    }
    if (nextJobs.status === 'fulfilled' && nextInfo.status === 'fulfilled') {
      if (refreshError && error.value === refreshError) {
        interaction.message.clearError()
      }
      refreshError = ''
    }
  }

  async function refreshPrinters(): Promise<void> {
    const version = ++printerVersion
    let result: PrinterInfo[]
    try {
      result = await desktop.listPrinters()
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
  }

  function setConfig(next: ConnectionConfig): void {
    config.value = structuredClone(next)
    allowedOrigins.value = next.allowedOrigins.join('\n')
  }

  async function showPrinters(): Promise<void> {
    section.value = 'printers'
    await refreshPrinters()
  }

  async function revokeTrust(id: string): Promise<void> {
    await desktop.revokeTrust(id)
    await refresh()
  }

  async function removeJob(id: string): Promise<void> {
    await desktop.removeJob(id)
    await refresh()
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
    if (!selectedPrinter.value) {
      throw new Error(trans('client.printers.select'))
    }
    const request = parsePrintRequest({
      copies: 1,
      document: createTestDocument(),
      idempotencyKey: crypto.randomUUID(),
      input: {},
      printerName: selectedPrinter.value,
    })
    await desktop.submit(request)
    section.value = 'jobs'
    await refresh()
  }

  async function createPairing(): Promise<void> {
    await desktop.createPairing()
    section.value = 'connection'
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

  async function configure(): Promise<void> {
    if (!config.value) {
      return
    }
    markServiceLoading()
    try {
      const result = await desktop.configure({
        ...config.value,
        allowedOrigins: allowedOrigins.value
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
      })
      setConfig(result.config)
      section.value = 'connection'
    } finally {
      await finishServiceTransition()
    }
  }

  async function menuAction(action: 'overview' | MenuAction): Promise<void> {
    switch (action) {
      case 'configuration':
        section.value = 'configuration'
        break
      case 'connection':
        section.value = 'connection'
        await refresh()
        break
      case 'history':
        section.value = 'history'
        await refresh()
        break
      case 'jobs':
        section.value = 'jobs'
        await refresh()
        break
      case 'logs':
        section.value = 'logs'
        logs.value = await desktop.listLogs()
        break
      case 'overview':
        section.value = 'overview'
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
        section.value = 'queue'
        await refresh()
        break
      case 'reconnect':
        markServiceLoading()
        try {
          await desktop.reconnect()
        } finally {
          await finishServiceTransition()
        }
        section.value = 'connection'
        break
      case 'test-page':
        await showPrinters()
        await printTestPage()
        break
    }
  }

  const offPrinterSelection = desktop.onPrinterSelection(updatePrinterSelection)
  const offPairingApproval = desktop.onPairingApproval(updatePairingApproval)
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
    void run(refreshPrinters)
  })
  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    offPrinterSelection()
    offPairingApproval()
  })

  return {
    allowedOrigins,
    closeWindow,
    completePairingApproval,
    completePrinterSelection,
    config,
    configure,
    createPairing,
    dispatchMenuAction: menuAction,
    error,
    info,
    jobs,
    jobsStatus,
    logs,
    pairingApproval,
    printers,
    printerSelection,
    printersStatus,
    printTestPage,
    refresh,
    refreshPrinters,
    removeJob,
    revokeTrust,
    run,
    section,
    selectedPrinter,
    serviceStatus,
    showPrinters,
  }
}
