// @vitest-environment jsdom
import { validate, version } from 'uuid'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'

import type {
  DesktopApi,
  PrintJob,
  PrintPreferences,
  ServerInfo,
} from '../shared/contracts'

import { desktopI18n } from '../renderer/locales/runtime'
import DesktopPanels from '../renderer/workspace/components/desktop-panels.vue'
import { useDesktopWorkspace } from '../renderer/workspace/composables/use-desktop-workspace'
import { createMessageManager } from '../renderer/workspace/interaction'
import { createWorkspaceRouter } from '../renderer/workspace/routes'

vi.mock('@printstack/print-studio/core', () => {
  return {
    createBuiltinElementRegistry() {
      return {}
    },
    createElement() {
      return {}
    },
    createPage() {
      return { elements: [] }
    },
    createSeedDocument() {
      return { name: '', pages: [], version: '1.0' }
    },
  }
})

const server: ServerInfo = {
  config: {
    allowedOrigins: [],
    certificatePath: '',
    host: '127.0.0.1',
    keyPath: '',
    port: 17890,
  },
  connections: 1,
  lastHeartbeat: null,
  pairing: null,
  trusts: [],
  url: 'ws://127.0.0.1:17890/v1',
}

const queuedJob: PrintJob = {
  createdAt: 1000,
  id: 'queued-job',
  printerName: 'Queue Printer',
  sequence: 1,
  source: 'desktop',
  status: 'queued',
  updatedAt: 1000,
  warnings: [],
}

const jobs: PrintJob[] = [
  queuedJob,
  {
    createdAt: 2000,
    error: 'Paper error',
    id: 'failed-job',
    printerName: 'Failed Printer',
    sequence: 2,
    source: 'web',
    status: 'failed',
    updatedAt: 2000,
    warnings: [],
  },
  {
    createdAt: 3000,
    id: 'submitted-job',
    printerName: 'Submitted Printer',
    sequence: 3,
    source: 'desktop',
    status: 'submitted',
    updatedAt: 3000,
    warnings: [],
  },
]

const printers = [
  {
    description: 'Office printer',
    displayName: 'Office',
    isDefault: true,
    name: 'office',
  },
]

const printPreferences: PrintPreferences = {
  renderTimeoutMs: 60000,
  submitTimeoutMs: 30000,
  warningPolicy: 'block',
}

let dispose: (() => void) | undefined

async function createFixture() {
  const desktop: DesktopApi = {
    completePairingApproval: vi.fn(async () => true),
    completePrinterSelection: vi.fn(async () => true),
    configure: vi.fn(async () => server),
    createPairing: vi.fn(async () => {
      return { code: '123456', expiresAt: 1000 }
    }),
    getPairingApproval: vi.fn(async () => null),
    getPrinterSelection: vi.fn(async () => null),
    getPrintPreferences: vi.fn(async (): Promise<PrintPreferences> => {
      return printPreferences
    }),
    listJobs: vi.fn(async () => jobs),
    listLogs: vi.fn(async () => []),
    listPrinters: vi.fn(async () => printers),
    onJobsChanged: vi.fn(() => () => {}),
    onPairingApproval: vi.fn(() => () => {}),
    onPrinterSelection: vi.fn(() => () => {}),
    onServerChanged: vi.fn(() => () => {}),
    reconnect: vi.fn(async () => server),
    removeJob: vi.fn(async () => true),
    revokeTrust: vi.fn(async () => {}),
    serverInfo: vi.fn(async () => server),
    setPrintPreferences: vi.fn(async (value: PrintPreferences) => value),
    setTheme: vi.fn(async () => {}),
    submit: vi.fn(async () => {
      throw new Error('Unexpected print request')
    }),
  }
  const interaction = {
    dialog: {
      confirm: vi.fn(async () => true),
    },
    message: createMessageManager(),
    window: {
      action: vi.fn(async () => {}),
      show: vi.fn(async () => {}),
    },
  }
  let workspace!: ReturnType<typeof useDesktopWorkspace>
  const app = createApp(
    defineComponent({
      setup() {
        workspace = useDesktopWorkspace(desktop, interaction)
        return () => h('main', [h(DesktopPanels, { workspace })])
      },
    }),
  )
  const container = document.createElement('div')
  document.body.append(container)
  const router = createWorkspaceRouter()
  await router.replace({ name: 'overview' })
  app.use(desktopI18n).use(router).mount(container)
  dispose = () => {
    app.unmount()
    container.remove()
  }
  return { container, desktop, interaction, router, workspace }
}

function clickButton(container: HTMLElement, label: string): void {
  const button = Array.from(container.querySelectorAll('button')).find(
    (element) => element.textContent?.trim() === label,
  )
  if (!button) {
    throw new Error(`Button not found: ${label}`)
  }
  button.click()
}

afterEach(() => {
  dispose?.()
  dispose = undefined
})

describe('desktop workspace', () => {
  it('uses route navigation for workspace pages and task views', async () => {
    const { container, router, workspace } = await createFixture()
    await workspace.dispatchMenuAction('history')
    expect(router.currentRoute.value.path).toBe('/jobs/history')
    expect(workspace.section.value).toBe('history')
    await workspace.dispatchMenuAction('printers')
    expect(router.currentRoute.value.path).toBe('/printers')
    expect(
      container.querySelector('[data-search-kind="printer"]'),
    ).not.toBeNull()
  })

  it('refreshes on a job event and releases subscriptions on unmount', async () => {
    const { desktop } = await createFixture()
    await vi.waitFor(() => expect(desktop.listJobs).toHaveBeenCalled())
    const calls = vi.mocked(desktop.listJobs).mock.calls.length
    const listener = vi.mocked(desktop.onJobsChanged).mock.calls[0]?.[0]
    expect(listener).toBeDefined()
    listener?.()
    await vi.waitFor(() =>
      expect(desktop.listJobs).toHaveBeenCalledTimes(calls + 1),
    )
    dispose?.()
    dispose = undefined
    listener?.()
    await nextTick()
    expect(desktop.listJobs).toHaveBeenCalledTimes(calls + 1)
  })
  it('prints a test page on the selected printer', async () => {
    const { desktop, workspace } = await createFixture()
    vi.mocked(desktop.submit).mockResolvedValueOnce(queuedJob)
    workspace.selectedPrinter.value = 'office'
    await workspace.printTestPage()
    expect(desktop.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        copies: 1,
        document: expect.objectContaining({ pages: [expect.any(Object)] }),
        input: {},
        printerName: 'office',
      }),
    )
    const submitted = vi.mocked(desktop.submit).mock.calls[0]?.[0]
    const id = submitted?.idempotencyKey
    expect(id && validate(id) && version(id) === 7).toBe(true)
  })

  it('shows the empty state when there are no recent jobs', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([])
    await workspace.refresh()
    await nextTick()
    expect(
      container.querySelector('.client__recent-jobs')?.textContent,
    ).toContain('暂无任务')
  })

  it('shows a canceled job as a removable history record', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([
      {
        ...queuedJob,
        error: 'Print job canceled',
        id: 'canceled-job',
        status: 'canceled',
      },
    ])
    await workspace.dispatchMenuAction('history')
    await nextTick()
    expect(container.textContent).toContain('已取消')
    expect(container.textContent).not.toContain('状态未知')
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(desktop.removeJob).toHaveBeenCalledWith('canceled-job')
    })
  })

  it('asks for confirmation before removing an unknown job', async () => {
    const { container, desktop, interaction, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([
      {
        ...queuedJob,
        error: 'Client stopped while submitting to the system queue',
        id: 'unknown-job',
        status: 'unknown',
      },
    ])
    await workspace.dispatchMenuAction('history')
    await nextTick()
    expect(container.textContent).toContain('状态未知')

    vi.mocked(interaction.dialog.confirm).mockResolvedValueOnce(false)
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(interaction.dialog.confirm).toHaveBeenCalled()
    })
    expect(desktop.removeJob).not.toHaveBeenCalled()

    vi.mocked(interaction.dialog.confirm).mockResolvedValueOnce(true)
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(desktop.removeJob).toHaveBeenCalledWith('unknown-job')
    })
  })

  it('shows unavailable service instead of retaining a stale running status', async () => {
    const { container, desktop, workspace } = await createFixture()
    await vi.waitFor(() =>
      expect(workspace.serviceStatus.value).toBe('running'),
    )
    expect(workspace.info.value?.connections).toBe(1)

    vi.mocked(desktop.serverInfo).mockRejectedValueOnce(new Error('offline'))
    await workspace.run(workspace.refresh)
    await nextTick()
    expect(workspace.serviceStatus.value).toBe('unavailable')
    expect(workspace.info.value).toBeUndefined()
    expect(container.textContent).toContain('不可用')
    expect(container.textContent).not.toContain('已认证的网页连接')

    await workspace.refresh()
    expect(workspace.serviceStatus.value).toBe('running')
    expect(workspace.info.value?.connections).toBe(1)
    expect(workspace.error.value).toBe('')

    let finishRestart: ((value: ServerInfo) => void) | undefined
    vi.mocked(desktop.reconnect).mockImplementationOnce(() => {
      return new Promise((resolve) => {
        finishRestart = resolve
      })
    })
    const restarting = workspace.run(() =>
      workspace.dispatchMenuAction('reconnect'),
    )
    expect(workspace.serviceStatus.value).toBe('loading')
    expect(workspace.info.value).toBeUndefined()
    if (!finishRestart) {
      throw new Error('Service restart was not requested')
    }
    finishRestart(server)
    await restarting
    expect(workspace.serviceStatus.value).toBe('running')
  })

  it('keeps the service loading while a restart is in progress', async () => {
    const { desktop, workspace } = await createFixture()
    await vi.waitFor(() =>
      expect(workspace.serviceStatus.value).toBe('running'),
    )
    let finishRestart: ((value: ServerInfo) => void) | undefined
    vi.mocked(desktop.reconnect).mockImplementationOnce(() => {
      return new Promise((resolve) => {
        finishRestart = resolve
      })
    })
    const restarting = workspace.dispatchMenuAction('reconnect')
    const infoCalls = vi.mocked(desktop.serverInfo).mock.calls.length

    await workspace.refresh()
    expect(desktop.serverInfo).toHaveBeenCalledTimes(infoCalls)
    expect(workspace.serviceStatus.value).toBe('loading')
    expect(workspace.info.value).toBeUndefined()

    if (!finishRestart) {
      throw new Error('Service restart was not requested')
    }
    finishRestart(server)
    await restarting
    expect(workspace.serviceStatus.value).toBe('running')
    expect(workspace.info.value).toEqual(server)
  })

  it('ignores a failed printer request superseded by a successful refresh', async () => {
    const { desktop, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    let rejectFirst: ((reason: Error) => void) | undefined
    vi.mocked(desktop.listPrinters).mockImplementationOnce(() => {
      return new Promise((_resolve, reject) => {
        rejectFirst = reject
      })
    })
    const firstRefresh = workspace.run(workspace.refreshPrinters)
    await workspace.refreshPrinters()
    if (!rejectFirst) {
      throw new Error('Printer refresh was not requested')
    }
    rejectFirst(new Error('Obsolete printer failure'))
    await firstRefresh
    expect(workspace.printersStatus.value).toBe('ready')
    expect(workspace.error.value).toBe('')
  })

  it('filters one task list and selects a system printer', async () => {
    const { container, desktop, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.jobsStatus.value).toBe('ready'))
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    expect(container.querySelectorAll('.client__job')).toHaveLength(3)

    clickButton(container, '进行中')
    await vi.waitFor(() => {
      expect(container.querySelectorAll('.client__job')).toHaveLength(1)
    })
    expect(container.textContent).toContain('queued-job')
    expect(container.textContent).not.toContain('failed-job')

    clickButton(container, '历史记录')
    await vi.waitFor(() => {
      expect(container.querySelectorAll('.client__job')).toHaveLength(2)
    })
    expect(container.textContent).toContain('Paper error')
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(desktop.removeJob).toHaveBeenCalledWith('failed-job')
    })

    await workspace.showPrinters()
    await nextTick()
    const printerButton =
      container.querySelector<HTMLButtonElement>('.client__device')
    const printButton = Array.from(container.querySelectorAll('button')).find(
      (element) => element.textContent?.trim() === '打印测试页',
    )
    expect(printerButton?.textContent).toContain('系统默认')
    expect(printButton?.disabled).toBe(true)
    printerButton?.click()
    await nextTick()
    expect(workspace.selectedPrinter.value).toBe('office')
    expect(printButton?.disabled).toBe(false)
  })
})
