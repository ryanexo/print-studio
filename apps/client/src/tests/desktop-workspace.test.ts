// @vitest-environment jsdom
import { validate, version } from 'uuid'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'

import type {
  DesktopApi,
  DesktopJob,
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
    actOnJob: vi.fn(async () => true),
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
    selectTlsFile: vi.fn(async () => null),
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
    interaction.message.dispose()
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

/** 查找工作区测试控件，缺失时报告对应选择器。 */
function findControl<T extends Element>(root: Element, selector: string): T {
  const control = root.querySelector<T>(selector)
  if (!control) {
    throw new Error(`Missing control: ${selector}`)
  }
  return control
}

afterEach(() => {
  dispose?.()
  dispose = undefined
})

describe('desktop workspace', () => {
  it('keeps invalid connection fields local and focuses the first error on save', async () => {
    const { container, desktop, workspace } = await createFixture()
    await workspace.dispatchMenuAction('configuration')
    await vi.waitFor(() =>
      expect(container.querySelector('form')).not.toBeNull(),
    )
    expect(container.querySelector('.t-alert--warning')).toBeNull()
    const [host, port] =
      container.querySelectorAll<HTMLInputElement>('form input')
    for (const [input, value] of [
      [host, '127.0.0.999'],
      [port, '65536'],
    ] as const) {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await nextTick()
    const notice = container.querySelector('.t-alert--warning')
    expect(notice?.textContent).toContain('有未保存的更改')
    expect(notice?.textContent).toContain('现有连接将断开')
    expect(notice?.nextElementSibling?.tagName).toBe('FOOTER')
    expect(container.querySelector('form footer .t-alert')).toBeNull()
    clickButton(container, '保存配置')
    await vi.waitFor(() => expect(document.activeElement).toBe(host))
    expect(desktop.configure).not.toHaveBeenCalled()
    expect(host.getAttribute('aria-invalid')).toBe('true')
    expect(port.getAttribute('aria-invalid')).toBe('true')
    const portError = document.getElementById(
      port.getAttribute('aria-describedby') ?? '',
    )
    expect(portError?.textContent).toContain('请输入 1–65535 之间的整数端口。')
    expect(port.value).toBe('65536')
    expect(container.textContent).not.toContain('Error invoking remote method')
    clickButton(container, '撤销更改')
    await vi.waitFor(() =>
      expect(container.querySelector('.t-alert--warning')).toBeNull(),
    )
  })

  it('rejects unsupported characters in listener edits and composition commits', async () => {
    const { container, workspace } = await createFixture()
    await workspace.dispatchMenuAction('configuration')
    const [host, port] =
      container.querySelectorAll<HTMLInputElement>('form input')
    for (const input of [host, port]) {
      const accepted = input.value
      input.dispatchEvent(
        new CompositionEvent('compositionstart', { bubbles: true }),
      )
      input.value = '中文'
      input.dispatchEvent(
        new CompositionEvent('compositionend', { bubbles: true, data: '中文' }),
      )
      await nextTick()
      expect(input.value).toBe(accepted)
    }
    const paste = new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      data: '12e3',
      inputType: 'insertFromPaste',
    })
    expect(port.dispatchEvent(paste)).toBe(false)
  })

  it('validates and saves individual origins without submitting pending input', async () => {
    const { container, desktop, workspace } = await createFixture()
    await workspace.dispatchMenuAction('configuration')
    const origin = findControl<HTMLInputElement>(
      container,
      'input[placeholder="https://print.example.com"]',
    )
    const enterOrigin = async (value: string) => {
      origin.value = value
      origin.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
    }
    await enterOrigin('https://print.example.com/path')
    clickButton(container, '添加来源')
    await vi.waitFor(() =>
      expect(container.textContent).toContain('请输入不带路径的 HTTPS 来源'),
    )
    expect(workspace.connectionDraft.value?.allowedOrigins).toEqual([])

    await enterOrigin('https://print.example.com')
    clickButton(container, '保存配置')
    await vi.waitFor(() =>
      expect(container.textContent).toContain('请先添加此来源'),
    )
    expect(desktop.configure).not.toHaveBeenCalled()

    clickButton(container, '添加来源')
    await vi.waitFor(() => expect(origin.value).toBe(''))
    await enterOrigin('https://print.example.com')
    clickButton(container, '添加来源')
    await vi.waitFor(() =>
      expect(container.textContent).toContain('此来源已在列表中'),
    )
    expect(workspace.connectionDraft.value?.allowedOrigins).toEqual([
      'https://print.example.com',
    ])
    await enterOrigin('')
    clickButton(container, '保存配置')
    await vi.waitFor(() =>
      expect(desktop.configure).toHaveBeenCalledWith({
        ...server.config,
        allowedOrigins: ['https://print.example.com'],
      }),
    )
  })

  it('fills TLS paths, preserves them on cancellation, and preserves a failed save for retry', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    await workspace.dispatchMenuAction('configuration')
    await vi.waitFor(() =>
      expect(container.querySelector('form')).not.toBeNull(),
    )
    vi.mocked(desktop.selectTlsFile)
      .mockResolvedValueOnce('C:/tls/cert.pem')
      .mockResolvedValueOnce('C:/tls/key.pem')
    clickButton(container, '选择证书…')
    await vi.waitFor(() =>
      expect(workspace.connectionDraft.value?.certificatePath).toBe(
        'C:/tls/cert.pem',
      ),
    )
    clickButton(container, '选择私钥…')
    await vi.waitFor(() =>
      expect(workspace.connectionDraft.value?.keyPath).toBe('C:/tls/key.pem'),
    )
    clickButton(container, '选择证书…')
    await vi.waitFor(() =>
      expect(desktop.selectTlsFile).toHaveBeenCalledTimes(3),
    )
    expect(workspace.connectionDraft.value?.certificatePath).toBe(
      'C:/tls/cert.pem',
    )

    vi.mocked(desktop.configure).mockResolvedValueOnce(null)
    clickButton(container, '保存配置')
    await vi.waitFor(() =>
      expect(container.querySelector('.t-alert--error')?.textContent).toContain(
        '未能保存配置',
      ),
    )
    expect(document.querySelector('.t-message.t-is-error')).toBeNull()
    expect(container.querySelector('.t-alert--warning')).not.toBeNull()
    expect(workspace.savedConfig.value?.certificatePath).toBe('')
    expect(workspace.connectionDraft.value?.certificatePath).toBe(
      'C:/tls/cert.pem',
    )

    const config = {
      ...server.config,
      certificatePath: 'C:/tls/cert.pem',
      keyPath: 'C:/tls/key.pem',
    }
    vi.mocked(desktop.configure).mockResolvedValueOnce({ ...server, config })
    clickButton(container, '保存配置')
    await vi.waitFor(() =>
      expect(
        document.querySelector('.t-message.t-is-success')?.textContent,
      ).toContain('配置已保存'),
    )
    expect(container.textContent).not.toContain('配置已保存')
    expect(container.querySelector('.t-alert--warning')).toBeNull()
    expect(desktop.configure).toHaveBeenLastCalledWith(config)
    expect(router.currentRoute.value.name).toBe('configuration')
    expect(workspace.savedConfig.value).toEqual(config)
  })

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

  it('keeps summary cards, status filter and row labels in sync', async () => {
    const { container, desktop, workspace } = await createFixture()
    const records: DesktopJob[] = [
      { ...queuedJob, id: 'waiting' },
      { ...queuedJob, id: 'paused', paused: true },
      { ...queuedJob, id: 'rendering', status: 'rendering' },
      { ...queuedJob, id: 'submitting', status: 'submitting' },
      { ...queuedJob, id: 'submitted', status: 'submitted' },
      { ...queuedJob, id: 'failed', status: 'failed' },
      { ...queuedJob, id: 'unknown', status: 'unknown' },
      { ...queuedJob, id: 'canceled', status: 'canceled' },
    ]
    vi.mocked(desktop.listJobs).mockResolvedValue(records)
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    const cards = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-job-metric]'),
    )
    const card = (name: string) => {
      const element = cards.find((button) =>
        button.textContent?.trim().startsWith(name),
      )
      if (!element) {
        throw new Error(`Summary card not found: ${name}`)
      }
      return element
    }
    const ids = () =>
      Array.from(container.querySelectorAll<HTMLElement>('tr[data-job-id]'))
        .map((row) => row.dataset.jobId)
        .sort()
    expect(card('任务总数').textContent).toContain('8')
    expect(card('执行中').textContent).toContain('2')
    expect(card('等待中').textContent).toContain('2')
    expect(card('已提交').textContent).toContain('1')
    expect(card('失败').textContent).toContain('1')
    card('执行中').click()
    await nextTick()
    expect(ids()).toEqual(['rendering', 'submitting'])
    expect(card('执行中').getAttribute('aria-pressed')).toBe('true')
    expect(
      findControl<HTMLInputElement>(container, '[data-job-state-filter] input')
        .value,
    ).toBe('执行中')
    for (const row of container.querySelectorAll('tr[data-job-id]')) {
      expect(row.querySelector('.t-tag')?.textContent).toContain('执行中')
    }
    card('等待中').click()
    await nextTick()
    expect(ids()).toEqual(['paused', 'waiting'])
    expect(
      container.querySelector('[data-job-id="paused"]')?.textContent,
    ).toContain('已暂停')
    card('失败').click()
    await nextTick()
    expect(ids()).toEqual(['failed'])
    card('已提交').click()
    await nextTick()
    expect(ids()).toEqual(['submitted'])
    card('任务总数').click()
    await nextTick()
    expect(ids()).toHaveLength(8)
    expect(
      container.querySelector('[data-job-id="unknown"]')?.textContent,
    ).toContain('状态未知')
    expect(
      container.querySelector('[data-job-id="canceled"]')?.textContent,
    ).toContain('已取消')
    expect(
      container.querySelectorAll('[data-job-list] .t-select'),
    ).toHaveLength(2)
  })

  it('sorts the complete result through table headers before pagination', async () => {
    const { container, desktop, workspace } = await createFixture()
    const records: DesktopJob[] = Array.from({ length: 12 }, (_, index) => {
      return {
        ...queuedJob,
        createdAt: 1000 + index,
        id: `sort-${String(index).padStart(2, '0')}`,
        status: index < 6 ? 'failed' : 'queued',
        updatedAt: 2000 + ((index * 7) % 12),
      }
    })
    vi.mocked(desktop.listJobs).mockResolvedValue(records)
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    const visible = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>('tr[data-job-id]'),
      ).map((row) => row.dataset.jobId)
    const sortHeader = async (title: string, direction: 'asc' | 'desc') => {
      const heading = Array.from(
        container.querySelectorAll<HTMLElement>('thead th'),
      ).find((item) => item.textContent?.trim() === title)
      if (!heading) {
        throw new Error(`Missing sortable table heading: ${title}`)
      }
      findControl<HTMLElement>(heading, `.t-table-sort-${direction}`).click()
      await nextTick()
    }
    expect(visible()[0]).toBe('sort-11')
    await sortHeader('提交时间', 'asc')
    expect(visible()).toEqual(records.slice(0, 10).map((record) => record.id))
    findControl<HTMLElement>(container, '.t-pagination li:nth-child(2)').click()
    await nextTick()
    expect(visible()).toEqual(['sort-10', 'sort-11'])
    findControl<HTMLInputElement>(
      container,
      '[data-job-id="sort-10"] input',
    ).click()
    await nextTick()
    await sortHeader('最近更新', 'asc')
    expect(visible()[0]).toBe('sort-00')
    expect(container.textContent).toContain('已选择 1 项')
    expect(container.textContent).toContain('其中 1 项在其他页')
    await sortHeader('状态', 'asc')
    expect(visible().slice(0, 6)).toEqual([
      'sort-11',
      'sort-10',
      'sort-09',
      'sort-08',
      'sort-07',
      'sort-06',
    ])
    await sortHeader('状态', 'desc')
    expect(visible().slice(0, 6)).toEqual([
      'sort-05',
      'sort-04',
      'sort-03',
      'sort-02',
      'sort-01',
      'sort-00',
    ])
  })

  it('shows distinct, actionable empty, filtered and unavailable states', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([])
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    let empty = findControl<HTMLElement>(container, '[data-job-empty]')
    expect(empty.querySelector('.t-empty__title')?.textContent).toBe('暂无任务')
    expect(empty.querySelector('.t-empty__description')?.textContent).toContain(
      '从网页提交打印',
    )
    expect(empty.querySelector('button')).toBeNull()

    vi.mocked(desktop.listJobs).mockResolvedValue(jobs)
    await workspace.refreshJobs()
    const search = findControl<HTMLInputElement>(
      container,
      'input[type=search]',
    )
    search.value = 'nothing matches'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    empty = findControl<HTMLElement>(container, '[data-job-empty]')
    expect(empty.querySelector('.t-empty__title')?.textContent).toBe(
      '没有匹配的任务',
    )
    expect(empty.querySelector('.t-empty__description')?.textContent).toContain(
      '调整搜索或筛选',
    )
    expect(
      empty
        .querySelector('button')
        ?.classList.contains('t-button--variant-outline'),
    ).toBe(true)
    clickButton(empty, '清除筛选')
    await nextTick()
    expect(search.value).toBe('')
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(3)

    workspace.jobs.value = []
    workspace.jobsStatus.value = 'unavailable'
    await nextTick()
    empty = findControl<HTMLElement>(container, '[data-job-empty]')
    expect(
      empty
        .querySelector('button')
        ?.classList.contains('t-button--variant-outline'),
    ).toBe(true)
    clickButton(empty, '刷新')
    await vi.waitFor(() => expect(workspace.jobsStatus.value).toBe('ready'))
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(3)
  })

  it('shows a canceled job as a removable history record', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([
      {
        ...queuedJob,
        error: 'Print job canceled',
        id: 'canceled-job',
        source: 'web:trust-id',
        status: 'canceled',
      },
    ])
    await workspace.dispatchMenuAction('history')
    await nextTick()
    const row = findControl(container, 'tbody tr')
    expect(row.textContent).toContain('已取消')
    expect(row.textContent).toContain('网页提交')
    expect(row.textContent).not.toContain('web:trust-id')
    expect(row.textContent).not.toContain('Print job canceled')
    findControl<HTMLInputElement>(row, 'input').click()
    await nextTick()
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(desktop.actOnJob).toHaveBeenCalledWith(
        'remove',
        'canceled-job',
        undefined,
      )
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
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    findControl<HTMLInputElement>(
      container,
      'input[type=radio][value="issues"]',
    )
      .closest('label')
      ?.click()
    await nextTick()
    const row = findControl(container, 'tbody tr')
    expect(row.textContent).toContain('状态未知')
    findControl<HTMLInputElement>(row, 'input').click()
    await nextTick()

    vi.mocked(interaction.dialog.confirm).mockResolvedValueOnce(false)
    const toolbar = findControl<HTMLElement>(
      container,
      '[data-job-batch-toolbar]',
    )
    const danger = findControl<HTMLElement>(toolbar, '[data-job-batch-danger]')
    const remove = findControl<HTMLButtonElement>(danger, '#job-batch-remove')
    expect(toolbar.textContent).not.toContain('取消任务')
    expect(danger.textContent).toContain('删除后无法恢复')
    expect(remove.classList.contains('t-button--theme-danger')).toBe(true)
    expect(remove.classList.contains('t-button--variant-outline')).toBe(true)
    remove.click()
    await vi.waitFor(() => {
      expect(interaction.dialog.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmLabel: '删除记录',
          message: expect.stringContaining('将永久删除 1 项记录'),
        }),
      )
    })
    expect(desktop.actOnJob).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(workspace.jobsBusy.value).toBe(false))
    await nextTick()
    expect(toolbar.textContent).toContain('已选择 1 项')

    vi.mocked(interaction.dialog.confirm).mockResolvedValueOnce(true)
    clickButton(container, '删除记录')
    await vi.waitFor(() => {
      expect(desktop.actOnJob).toHaveBeenCalledWith(
        'remove',
        'unknown-job',
        undefined,
      )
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

  it('keeps list filters and open details when a live task changes phase', async () => {
    const { container, desktop, workspace } = await createFixture()
    const live: DesktopJob = {
      ...queuedJob,
      events: [{ at: 1200, state: 'rendering' }],
      id: 'live-job',
      name: 'Live packing list',
      printerName: 'office',
      status: 'rendering',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([live, ...jobs])
    await workspace.dispatchMenuAction('jobs')
    const search = findControl<HTMLInputElement>(
      container,
      'input[type=search]',
    )
    search.value = 'packing'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(
      container
        .querySelector('[role="progressbar"]')
        ?.hasAttribute('aria-valuenow'),
    ).toBe(false)
    findControl<HTMLButtonElement>(
      container,
      '[data-search-value="live-job"]',
    ).click()
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    vi.mocked(desktop.listJobs).mockResolvedValue([
      { ...live, status: 'submitted' },
      ...jobs,
    ])
    await workspace.refreshJobs()
    await nextTick()
    expect(document.body.contains(dialog)).toBe(true)
    expect(dialog.textContent).toContain('已提交系统队列')
    expect(search.value).toBe('packing')
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(container.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('restores focus to the row action button after dismissing the menu or details', async () => {
    const { container, workspace } = await createFixture()
    await workspace.dispatchMenuAction('jobs')
    const row = findControl<HTMLElement>(
      container,
      'tr[data-job-id="queued-job"]',
    )
    const trigger = findControl<HTMLButtonElement>(
      row,
      '[aria-controls="job-actions"]',
    )

    const anchor = findControl<HTMLElement>(container, '[data-job-menu-anchor]')
    // jsdom 的锚点默认无尺寸，TDesign 会因此关闭弹层。
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 30, 1, 1),
    )

    const accepted = row.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 20,
        clientY: 30,
      }),
    )
    expect(accepted).toBe(false)
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const details = await vi.waitFor(() => {
      const button = findControl<HTMLButtonElement>(
        document.body,
        '#job-actions button',
      )
      expect(document.activeElement).toBe(button)
      return button
    })
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    details.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
    )
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)

    trigger.click()
    const menuDetails = await vi.waitFor(() =>
      findControl<HTMLButtonElement>(document.body, '#job-actions button'),
    )
    menuDetails.click()
    const drawer = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    findControl<HTMLButtonElement>(drawer, 'button[aria-label]').click()
    await vi.waitFor(() => {
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger)
    })
  })

  it('offers inline reprinting only for eligible history records', async () => {
    const { container, desktop, interaction, workspace } = await createFixture()
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      id: 'reprintable',
      printerName: 'office',
      status: 'submitted',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([
      target,
      { ...target, canReprint: false, id: 'expired' },
      { ...target, id: 'missing', printerName: 'Removed Printer' },
    ])
    await workspace.dispatchMenuAction('history')
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))

    const expired = findControl(container, '[data-job-id="expired"]')
    expect(expired.textContent).not.toContain('重新打印')
    expect(expired.textContent).not.toContain('删除记录')
    expect(
      expired.querySelector('[aria-controls="job-actions"]'),
    ).not.toBeNull()

    const reprintable = findControl<HTMLElement>(
      container,
      '[data-job-id="reprintable"]',
    )
    clickButton(reprintable, '重新打印')
    await vi.waitFor(() => {
      expect(interaction.dialog.confirm).toHaveBeenCalled()
      expect(desktop.actOnJob).toHaveBeenCalledWith(
        'reprint',
        target.id,
        undefined,
      )
    })

    const missing = findControl<HTMLElement>(
      container,
      '[data-job-id="missing"]',
    )
    clickButton(missing, '选择打印机')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    expect(dialog.textContent).toContain('原打印机已不在系统列表中')
    expect(desktop.actOnJob).toHaveBeenCalledTimes(1)
  })

  it('supports reprinting an off-page task selected from workspace search', async () => {
    const { container, desktop, workspace } = await createFixture()
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      copies: 2,
      id: 'old-record',
      name: 'Old record',
      printerName: 'office',
      status: 'submitted',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([
      ...Array.from({ length: 11 }, (_, index) => {
        return { ...queuedJob, createdAt: 2000 + index, id: String(index) }
      }),
      target,
    ])
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    expect(
      container.querySelector('[data-search-value="old-record"]'),
    ).toBeNull()
    workspace.requestedJobId.value = target.id
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    const copies = findControl<HTMLInputElement>(
      dialog,
      'input[name=job-copies]',
    )
    copies.value = '3'
    copies.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    clickButton(dialog, '重新打印')
    await vi.waitFor(() =>
      expect(desktop.actOnJob).toHaveBeenCalledWith('reprint', target.id, {
        copies: 3,
        printerName: target.printerName,
      }),
    )
  })

  it('preserves removed printer history and requires a current destination', async () => {
    const { container, desktop, workspace } = await createFixture()
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      id: 'removed-printer-job',
      name: 'Previous receipt',
      printerName: 'Removed Printer',
      status: 'failed',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([target])
    await workspace.dispatchMenuAction('jobs')
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    await vi.waitFor(() =>
      expect(container.textContent).toContain('系统未找到'),
    )
    expect(container.textContent).toContain('Removed Printer')
    clickButton(container, '选择打印机')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    expect(dialog.textContent).toContain('原打印机已不在系统列表中')
    expect(dialog.textContent).toContain('请选择当前存在的打印机')
    const retry = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '重试任务',
    )
    expect(retry?.disabled).toBe(true)
    expect(desktop.actOnJob).not.toHaveBeenCalled()

    const select = findControl<HTMLElement>(
      dialog,
      '.job-drawer__resubmit .t-select',
    )
    select.click()
    const officeOption = await vi.waitFor(() => {
      const option = Array.from(
        document.querySelectorAll<HTMLElement>('.t-select-option'),
      ).find((entry) => entry.textContent?.trim() === 'Office')
      if (!option) {
        throw new Error('Available printer option was not shown')
      }
      return option
    })
    officeOption.click()
    await nextTick()
    expect(retry?.disabled).toBe(false)
    retry?.click()
    await vi.waitFor(() =>
      expect(desktop.actOnJob).toHaveBeenCalledWith('retry', target.id, {
        copies: 1,
        printerName: 'office',
      }),
    )
    vi.mocked(desktop.listPrinters).mockResolvedValue([])
    await workspace.refreshPrinters(true)
    await nextTick()
    expect(dialog.textContent).toContain('系统中没有可用的打印机')
    expect(retry?.disabled).toBe(true)
  })

  it('refreshes destinations and skips deleted printers during batch resubmission', async () => {
    const { desktop, interaction, workspace } = await createFixture()
    const available: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      id: 'available',
      printerName: 'office',
      status: 'failed',
    }
    const removed: DesktopJob = {
      ...available,
      id: 'removed',
      printerName: 'removed',
    }
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    const warning = vi.spyOn(interaction.message, 'warning')
    await workspace.actOnJobs('retry', [available, removed])
    expect(desktop.listPrinters).toHaveBeenCalledWith(true)
    expect(desktop.actOnJob).toHaveBeenCalledTimes(1)
    expect(desktop.actOnJob).toHaveBeenCalledWith(
      'retry',
      available.id,
      undefined,
    )
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('1 项的打印机已不存在'),
    )

    vi.mocked(desktop.listPrinters).mockRejectedValueOnce(
      new Error('enumeration failed'),
    )
    await workspace.actOnJobs('retry', [available])
    expect(desktop.actOnJob).toHaveBeenCalledTimes(1)
    expect(workspace.printersStatus.value).toBe('unavailable')
    expect(warning).toHaveBeenCalledWith('无法确认打印机列表，请刷新后重试。')
  })

  it('does not submit when a previously selected printer disappears during confirmation', async () => {
    const { desktop, interaction, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      printerName: 'office',
      status: 'failed',
    }
    const warning = vi.spyOn(interaction.message, 'warning')
    vi.mocked(desktop.listPrinters).mockResolvedValueOnce([])
    await workspace.actOnJobs('retry', [target], { printerName: 'office' })
    expect(desktop.actOnJob).not.toHaveBeenCalled()
    expect(workspace.printers.value).toEqual([])
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('打印机已不存在'),
    )
  })

  it('preserves an alternate destination selected before the printer list changes', async () => {
    const { desktop, workspace } = await createFixture()
    const alternate = {
      description: '',
      displayName: 'Backup',
      isDefault: false,
      name: 'backup',
    }
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      id: 'changing-printers',
      printerName: 'office',
      status: 'submitted',
    }
    vi.mocked(desktop.listPrinters).mockResolvedValue([...printers, alternate])
    vi.mocked(desktop.listJobs).mockResolvedValue([target])
    await workspace.dispatchMenuAction('jobs')
    await workspace.refreshPrinters(true)
    workspace.requestedJobId.value = target.id
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    const reprint = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '重新打印',
    )
    findControl<HTMLElement>(dialog, '.job-drawer__resubmit .t-select').click()
    const option = await vi.waitFor(() => {
      const entry = Array.from(
        document.querySelectorAll<HTMLElement>('.t-select-option'),
      ).find((element) => element.textContent?.trim() === 'Backup')
      if (!entry) {
        throw new Error('Alternate printer option was not shown')
      }
      return entry
    })
    option.click()
    await nextTick()
    vi.mocked(desktop.listPrinters).mockResolvedValue([alternate])
    await workspace.refreshPrinters(true)
    await nextTick()
    expect(dialog.textContent).toContain('原打印机已不在系统列表中')
    expect(reprint?.disabled).toBe(false)
    reprint?.click()
    await vi.waitFor(() =>
      expect(desktop.actOnJob).toHaveBeenCalledWith('reprint', target.id, {
        copies: 1,
        printerName: 'backup',
      }),
    )
  })

  it('lets an open details drawer recover after printer enumeration fails', async () => {
    const { desktop, workspace } = await createFixture()
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      id: 'unverified-printer',
      printerName: 'office',
      status: 'submitted',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([target])
    await workspace.dispatchMenuAction('jobs')
    workspace.requestedJobId.value = target.id
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '[role="dialog"]'),
    )
    vi.mocked(desktop.listPrinters).mockRejectedValueOnce(
      new Error('enumeration failed'),
    )
    await workspace.run(() => workspace.refreshPrinters(true))
    await nextTick()
    expect(dialog.textContent).toContain('打印机列表尚未确认')
    const reprint = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '重新打印',
    )
    expect(reprint?.disabled).toBe(true)
    clickButton(dialog, '刷新打印机')
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    await nextTick()
    expect(reprint?.disabled).toBe(false)
  })

  it('does not use stale printer results when a resubmission refresh is superseded', async () => {
    const { desktop, interaction, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    let finish: ((result: typeof printers) => void) | undefined
    vi.mocked(desktop.listPrinters).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const target: DesktopJob = {
      ...queuedJob,
      canReprint: true,
      printerName: 'office',
      status: 'failed',
    }
    const warning = vi.spyOn(interaction.message, 'warning')
    const submitting = workspace.actOnJobs('retry', [target])
    await vi.waitFor(() => expect(finish).toBeDefined())
    await workspace.refreshPrinters(true)
    finish?.(printers)
    await submitting
    expect(desktop.actOnJob).not.toHaveBeenCalled()
    expect(warning).toHaveBeenCalledWith('无法确认打印机列表，请刷新后重试。')
  })

  it('keeps TDesign table selections across pages and selects only the visible page', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue(
      Array.from({ length: 11 }, (_, index) => {
        return {
          ...queuedJob,
          createdAt: queuedJob.createdAt + index,
          id: `paged-${index}`,
        }
      }),
    )
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    findControl<HTMLInputElement>(
      container,
      'thead input[type=checkbox]',
    ).click()
    await nextTick()
    expect(container.textContent).toContain('已选择 10 项')
    findControl<HTMLElement>(container, '.t-pagination li:nth-child(2)').click()
    await nextTick()
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(
      findControl<HTMLInputElement>(container, 'thead input[type=checkbox]')
        .checked,
    ).toBe(false)
    expect(container.textContent).toContain('已选择 10 项')
  })

  it('filters one task list and selects a system printer', async () => {
    const { container, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.jobsStatus.value).toBe('ready'))
    await workspace.dispatchMenuAction('jobs')
    await nextTick()
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(3)

    findControl<HTMLInputElement>(
      container,
      'input[type=radio][value="active"]',
    )
      .closest('label')
      ?.click()
    await vi.waitFor(() => {
      expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    })
    expect(
      container.querySelector('[data-search-value="queued-job"]'),
    ).not.toBeNull()
    expect(container.textContent).not.toContain('failed-job')

    findControl<HTMLInputElement>(
      container,
      'input[type=radio][value="issues"]',
    )
      .closest('label')
      ?.click()
    await nextTick()
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(container.querySelector('tbody')?.textContent).not.toContain(
      'Paper error',
    )
    findControl<HTMLButtonElement>(
      container,
      '[data-search-value="failed-job"]',
    ).click()
    await nextTick()
    const technicalDetails = findControl<HTMLDetailsElement>(
      document.body,
      '.job-details-drawer details',
    )
    expect(technicalDetails.open).toBe(false)
    expect(technicalDetails.textContent).toContain('Paper error')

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
