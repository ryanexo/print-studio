import type { Designer } from '@printstack/print-studio'
import type { Ref } from 'vue'

import { parsePrintRequest } from '@printstack/print-protocol'
import { createDesigner } from '@printstack/print-studio'
import {
  buildSampleInput,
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
  PrinterInfo,
  PrinterSelection,
  PrintJob,
  ServerInfo,
} from '../shared/contracts'

import { trans } from './locales/runtime'

type Section =
  | 'configuration'
  | 'connection'
  | 'designer'
  | 'history'
  | 'jobs'
  | 'logs'
  | 'printers'
  | 'queue'

/** 创建独立的系统打印测试模板，保留当前设计文档。 */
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

/** 协调设计器、桌面 IPC 操作及工作区状态。 */
export function useDesktopWorkspace(
  host: Ref<HTMLElement | undefined>,
  desktop: DesktopApi,
) {
  const printers = ref<PrinterInfo[]>([])
  const selectedPrinter = ref('')
  const printerSelection = ref<null | PrinterSelection>(null)
  const selectionPrinter = ref('')
  const copies = ref(1)
  const jobs = ref<PrintJob[]>([])
  const logs = ref<string[]>([])
  const info = ref<ServerInfo>()
  const config = ref<ConnectionConfig>()
  const allowedOrigins = ref('')
  const section = ref<Section>('connection')
  const error = ref('')
  let studio: Designer | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      error.value = ''
      await action()
    } catch (cause) {
      reportError(cause)
    }
  }

  let refreshVersion = 0
  let printerVersion = 0
  let selectionVersion = 0
  let disposed = false

  function reportError(cause: unknown): void {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }

  function updatePrinterSelection(request: null | PrinterSelection): void {
    selectionVersion++
    printerSelection.value = request
    selectionPrinter.value = ''
  }

  async function completePrinterSelection(name: null | string): Promise<void> {
    const request = printerSelection.value
    if (request) {
      await desktop.completePrinterSelection(request.id, name)
    }
  }

  async function refresh(): Promise<void> {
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
    } else {
      reportError(nextJobs.reason)
    }
    if (nextInfo.status === 'fulfilled') {
      info.value = nextInfo.value
      if (!config.value) {
        setConfig(nextInfo.value.config)
      }
    } else {
      reportError(nextInfo.reason)
    }
  }

  async function refreshPrinters(): Promise<void> {
    const version = ++printerVersion
    const result = await desktop.listPrinters()
    if (disposed || version !== printerVersion) {
      return
    }
    printers.value = result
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

  async function open(): Promise<void> {
    const content = await desktop.openDocument()
    if (content !== null) {
      studio?.document.loadJson(content)
    }
  }

  async function save(): Promise<void> {
    if (studio) {
      await desktop.saveDocument(studio.export.json())
    }
  }

  async function print(testPage = false): Promise<void> {
    if (!studio || !selectedPrinter.value) {
      throw new Error(trans('client.printers.select'))
    }
    const document: unknown = testPage
      ? createTestDocument()
      : JSON.parse(studio.export.json())
    const request = parsePrintRequest({
      copies: testPage ? 1 : copies.value,
      document,
      idempotencyKey: crypto.randomUUID(),
      input: testPage ? {} : buildSampleInput(studio.document.data),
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

  async function configure(): Promise<void> {
    if (!config.value) {
      return
    }
    info.value = await desktop.configure({
      ...config.value,
      allowedOrigins: allowedOrigins.value
        .split('\n')
        .map((value) => value.trim())
        .filter(Boolean),
    })
    refreshVersion++
    setConfig(info.value.config)
    section.value = 'connection'
  }

  async function menuAction(action: MenuAction): Promise<void> {
    switch (action) {
      case 'configuration':
        section.value = 'configuration'
        break
      case 'connection':
        section.value = 'connection'
        await refresh()
        break
      case 'designer':
        section.value = 'designer'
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
      case 'open':
        await open()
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
        await desktop.reconnect()
        await refresh()
        section.value = 'connection'
        break
      case 'test-page':
        await showPrinters()
        await print(true)
        break
    }
  }

  const offMenu = desktop.onMenuAction(
    (action) => void run(() => menuAction(action)),
  )
  const offDocument = desktop.onOpenDocument((content) => {
    void run(async () => studio?.document.loadJson(content))
  })
  const offPrinterSelection = desktop.onPrinterSelection(updatePrinterSelection)
  const initialSelectionVersion = selectionVersion
  void desktop.getPrinterSelection().then((request) => {
    if (!disposed && selectionVersion === initialSelectionVersion) {
      updatePrinterSelection(request)
    }
  }, reportError)

  onMounted(() => {
    void refresh().finally(scheduleRefresh)
    void run(async () => {
      if (!host.value) {
        throw new Error(trans('client.workspace.missingHost'))
      }
      studio = createDesigner({ persistPreferences: true })
      await studio.mount({ el: host.value, mode: 'iframe' })
    })
  })
  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    offMenu()
    offDocument()
    offPrinterSelection()
    studio?.dispose()
  })

  return {
    allowedOrigins,
    completePrinterSelection,
    config,
    configure,
    copies,
    createPairing,
    error,
    info,
    jobs,
    logs,
    open,
    print,
    printers,
    printerSelection,
    refreshPrinters,
    removeJob,
    revokeTrust,
    run,
    save,
    section,
    selectedPrinter,
    selectionPrinter,
    showPrinters,
  }
}
