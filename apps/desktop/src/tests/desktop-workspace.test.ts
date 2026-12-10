// @vitest-environment jsdom
import { validate, version } from 'uuid'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'

import type {
  DesktopApi,
  DesktopDialogResult,
  DesktopJob,
  DesktopJobDetail,
  DesktopJobStatistics,
  PrintJob,
  PrintPreferences,
  ServerInfo,
} from '../shared/contracts'
import type { DesktopUpdateState } from '../shared/update'

import { useDesktopWorkspace } from '../renderer/composables/use-desktop-workspace'
import DialogApp from '../renderer/dialogs/dialog-app.vue'
import DesktopPanels from '../renderer/layouts/desktop-panels.vue'
import { desktopI18n } from '../renderer/locales/runtime'
import { createWorkspaceRouter } from '../renderer/router'
import * as workspaceInteraction from '../renderer/services/interaction'
import {
  readPrintPreviewHtml,
  serializePrintPreview,
} from '../renderer/services/print-preview-html'

vi.mock('../renderer/components/printing/print-sheet-preview.vue', async () => {
  const { defineComponent, h, onMounted } = await import('vue')
  return {
    default: defineComponent({
      emits: ['ready', 'pages', 'failure'],
      setup(_props, { emit }) {
        onMounted(() => {
          emit('pages', 1)
          emit('ready', true)
        })
        return () => h('div', { 'aria-label': '第 1 / 1 页', role: 'img' })
      },
    }),
  }
})

vi.mock('@printstack/print-studio', () => {
  return {
    createDesigner() {
      const document = { name: '', pages: [{ elements: [] }], version: '1.0' }
      return {
        dispose() {},
        document: {
          data: document,
          rename(name: string) {
            document.name = name
          },
        },
        page: {
          active: {
            elements: { add() {} },
            update() {},
          },
        },
      }
    },
  }
})

const server: ServerInfo = {
  config: {
    certificatePath: '',
    host: '127.0.0.1',
    keyPath: '',
    pairingMode: 'approval',
    port: 17890,
    tlsEnabled: false,
  },
  connections: 1,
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

const jobs: DesktopJob[] = [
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
  maxPages: 2000,
  renderTimeoutMs: 60000,
  submitTimeoutMs: 30000,
  warningPolicy: 'block',
}

let dispose: (() => void) | undefined

async function createFixture(addressInUse = false) {
  const general = {
    closeBehavior: 'ask' as const,
    jobRetentionDays: 30,
    launchAtLogin: null,
    logging: { directory: 'logs', enabled: true, retentionDays: 7 },
    loggingWriteFailed: false,
    trayEnabled: false,
  }
  let updateChanged: (() => void) | undefined
  const unsubscribeUpdate = vi.fn()
  const desktop: DesktopApi = {
    actOnJob: vi.fn(async () => true),
    clearJobHistory: vi.fn(async () => 0),
    clearLogs: vi.fn(async () => {}),
    completePairingApproval: vi.fn(async () => true),
    completePrinterSelection: vi.fn(async () => true),
    configure: vi.fn(async (config) => {
      return { ...server, config: structuredClone(config) }
    }),
    createPairing: vi.fn(async () => {
      return { code: '135790', expiresAt: 1000 }
    }),
    deleteGeneratedTlsCertificates: vi.fn(async () => null),
    editJob: vi.fn(async () => true),
    generateTlsCertificate: vi.fn(async () => null),
    getGeneralPreferences: vi.fn(async () => general),
    getJobArtifact: vi.fn(async () => null),
    getJobDetail: vi.fn(async (id: string) => {
      const job = jobs.find((entry) => entry.id === id)
      return job ? { attempts: [], events: [], job } : null
    }),
    getJobStatistics: vi.fn(async (): Promise<DesktopJobStatistics> => {
      return {
        canceled: 0,
        failed: 0,
        submitted: 0,
        total: jobs.length,
        unknown: 0,
      }
    }),
    getPairingApproval: vi.fn(async () => null),
    getPrinterSelection: vi.fn(async () => null),
    getPrinterSettings: vi.fn(async () => {
      return {
        defaultPrinter: 'office',
        silentPrinter: { mode: 'default' as const },
      }
    }),
    getPrintPreferences: vi.fn(async (): Promise<PrintPreferences> => {
      return printPreferences
    }),
    getTheme: vi.fn(async () => 'light' as const),
    listJobs: vi.fn(async () => jobs),
    listLogs: vi.fn(async () => {
      return {
        date: null,
        dates: [],
        dayBytes: 0,
        entries: [],
        totalBytes: 0,
        truncated: false,
      }
    }),
    listPrinters: vi.fn(async () => printers),
    onJobsChanged: vi.fn(() => () => {}),
    onPairingApproval: vi.fn(() => () => {}),
    onPrinterSelection: vi.fn(() => () => {}),
    onServerChanged: vi.fn(() => () => {}),
    onThemeChanged: vi.fn(() => () => {}),
    openGeneratedTlsLocation: vi.fn(async () => true),
    openLogDirectory: vi.fn(async () => {}),
    pathForFile: vi.fn((file: File) => file.name),
    print: vi.fn(async () => null),
    reconnect: vi.fn(async () => server),
    removeJob: vi.fn(async () => true),
    reorderJob: vi.fn(async () => true),
    reprintJob: vi.fn(async () => queuedJob),
    resetData: vi.fn(async () => 'started' as const),
    revokeTrust: vi.fn(async () => {}),
    selectLogDirectory: vi.fn(async () => null),
    selectTlsFile: vi.fn(async () => null),
    serverInfo: vi.fn(async () =>
      addressInUse
        ? { config: server.config, error: 'address-in-use' as const }
        : { ...server, generatedTls: { count: 0, inUse: false } },
    ),
    setGeneralPreferences: vi.fn(async () => general),
    setPrinterSettings: vi.fn(async (change) => {
      return {
        defaultPrinter: change.kind === 'defaultPrinter' ? change.value : null,
        silentPrinter:
          change.kind === 'silentPrinter' ? change.value : { mode: 'default' },
      }
    }),
    setPrintPreferences: vi.fn(async (value: PrintPreferences) => value),
    setTheme: vi.fn(async () => {}),
    submit: vi.fn(async () => {
      throw new Error('Unexpected print request')
    }),
    testListener: vi.fn(async () => true),
    updates: {
      decide: vi.fn(async () => {}),
      dismiss: vi.fn(async () => {}),
      install: vi.fn(async () => 'unavailable' as const),
      onChanged: vi.fn((listener) => {
        updateChanged = listener
        return unsubscribeUpdate
      }),
      state: vi.fn(async (): Promise<DesktopUpdateState> => {
        return { phase: 'disabled' }
      }),
    },
  }
  const interaction = workspaceInteraction.createInteraction(window.interaction)
  interaction.window = {
    ...interaction.window,
    action: vi.fn(async () => {}),
    show: vi.fn(async () => {}),
  }
  const confirm = vi
    .spyOn(interaction.dialog, 'confirm')
    .mockResolvedValue(true)
  const useInteraction = vi
    .spyOn(workspaceInteraction, 'useInteraction')
    .mockReturnValue(interaction)
  let workspace!: ReturnType<typeof useDesktopWorkspace>
  const app = createApp(
    defineComponent({
      setup() {
        workspace = useDesktopWorkspace(desktop, interaction)
        const request = interaction.dialog.request
        return () =>
          h('main', [
            h(DesktopPanels, { workspace }),
            request.value
              ? h(DialogApp, {
                  key: request.value.id,
                  onComplete: (id: string, result: DesktopDialogResult) =>
                    interaction.dialog.complete(id, result),
                  request: request.value,
                  workspace,
                })
              : null,
          ])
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
    confirm.mockRestore()
    useInteraction.mockRestore()
    container.remove()
  }
  return {
    container,
    desktop,
    interaction,
    router,
    unsubscribeUpdate,
    updateChanged,
    workspace,
  }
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

/** 读取渲染在工作区外的错误消息。 */
function errorMessages(): string {
  return Array.from(
    document.querySelectorAll('.t-message.t-is-error'),
    (message) => message.textContent,
  ).join(' ')
}

afterEach(() => {
  dispose?.()
  dispose = undefined
})

describe('desktop offline update workspace', () => {
  it('withdraws a stale approval and sends only an explicit current decision', async () => {
    const { desktop, interaction, unsubscribeUpdate, updateChanged } =
      await createFixture()
    const offer = {
      id: 'first',
      origin: 'https://trusted.example',
      phase: 'offered',
      size: 1024 * 1024,
      version: '1.2.3',
    } as const
    vi.mocked(desktop.updates.state).mockResolvedValue(offer)
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toMatchObject({
        kind: 'notice',
      }),
    )
    expect(document.body.textContent).toContain(offer.origin)

    vi.mocked(desktop.updates.state).mockResolvedValue({ phase: 'idle' })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toBeUndefined(),
    )
    expect(desktop.updates.decide).not.toHaveBeenCalled()

    vi.mocked(desktop.updates.state).mockResolvedValue({
      ...offer,
      id: 'second',
    })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toMatchObject({
        kind: 'notice',
      }),
    )
    clickButton(document.body, '接收安装包')
    await vi.waitFor(() =>
      expect(desktop.updates.decide).toHaveBeenCalledExactlyOnceWith(
        'second',
        true,
      ),
    )
    dispose?.()
    dispose = undefined
    expect(unsubscribeUpdate).toHaveBeenCalledOnce()
  })

  it('automatically replaces upload progress with one install confirmation and lets the user reopen it later', async () => {
    const { desktop, interaction, updateChanged, workspace } =
      await createFixture()
    const ready = {
      canInstall: true,
      id: 'ready',
      phase: 'ready',
      version: '1.2.3',
    } as const
    vi.mocked(desktop.updates.state).mockResolvedValue({
      phase: 'receiving',
      received: 512,
      size: 1024,
      version: ready.version,
    })
    const openProgress = workspace.openUpdate()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value?.kind).toBe('update-receiving'),
    )

    vi.mocked(desktop.updates.state).mockResolvedValue(ready)
    updateChanged?.()
    await openProgress
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toMatchObject({
        canInstall: true,
        kind: 'update-ready',
        version: ready.version,
      }),
    )
    expect(desktop.updates.install).not.toHaveBeenCalled()

    const firstPrompt = interaction.dialog.request.value
    if (!firstPrompt) {
      throw new Error('Missing automatic install confirmation')
    }

    const refreshReady = { ...ready }
    vi.mocked(desktop.updates.state).mockResolvedValue(refreshReady)
    const later = workspace.openUpdate()
    await vi.waitFor(() =>
      expect(workspace.updateState.value).toBe(refreshReady),
    )
    clickButton(document.body, '稍后')
    await later
    expect(interaction.dialog.request.value).toBeUndefined()
    expect(desktop.updates.install).not.toHaveBeenCalled()
    expect(desktop.updates.dismiss).not.toHaveBeenCalled()

    vi.mocked(desktop.updates.install).mockResolvedValue('started')
    const confirm = workspace.openUpdate()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value?.kind).toBe('update-ready'),
    )
    interaction.dialog.complete(firstPrompt.id, true)
    expect(interaction.dialog.request.value?.kind).toBe('update-ready')
    expect(desktop.updates.install).not.toHaveBeenCalled()

    clickButton(document.body, '退出并安装')
    await confirm
    expect(desktop.updates.install).toHaveBeenCalledExactlyOnceWith(ready.id)
  })

  it('does not automatically reopen an install prompt when printing is busy', async () => {
    const { desktop, interaction, updateChanged, workspace } =
      await createFixture()
    const ready = {
      canInstall: true,
      id: 'ready',
      phase: 'ready',
      version: '1.2.3',
    } as const
    vi.mocked(desktop.updates.state).mockResolvedValue(ready)
    vi.mocked(desktop.updates.install).mockImplementationOnce(async () => {
      updateChanged?.()
      return 'busy'
    })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value?.kind).toBe('update-ready'),
    )
    clickButton(document.body, '退出并安装')
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toMatchObject({
        kind: 'notice',
        message: expect.stringContaining('还有未完成的打印任务'),
      }),
    )
    const busy = interaction.dialog.request.value
    if (!busy) {
      throw new Error('Missing print queue notice')
    }
    interaction.dialog.complete(busy.id, true)
    expect(interaction.dialog.request.value).toBeUndefined()
    expect(desktop.updates.install).toHaveBeenCalledExactlyOnceWith(ready.id)
    expect(desktop.updates.dismiss).not.toHaveBeenCalled()
    expect(workspace.updateState.value).toEqual(ready)
  })

  it('withdraws the automatic install prompt when the verified package becomes unavailable', async () => {
    const { desktop, interaction, updateChanged } = await createFixture()
    vi.mocked(desktop.updates.state).mockResolvedValue({
      canInstall: true,
      id: 'ready',
      phase: 'ready',
      version: '1.2.3',
    })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value?.kind).toBe('update-ready'),
    )

    vi.mocked(desktop.updates.state).mockResolvedValue({ phase: 'idle' })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toBeUndefined(),
    )
    expect(desktop.updates.install).not.toHaveBeenCalled()
  })

  it('lets a development client discard a verified package without offering installation', async () => {
    const { desktop, interaction, updateChanged, workspace } =
      await createFixture()
    vi.mocked(desktop.updates.state).mockResolvedValue({
      canInstall: false,
      id: 'test-package',
      phase: 'ready',
      version: '1.2.3',
    })
    updateChanged?.()
    await vi.waitFor(() =>
      expect(workspace.updateState.value?.phase).toBe('ready'),
    )
    expect(interaction.dialog.request.value).toBeUndefined()

    const dialog = workspace.openUpdate()
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toMatchObject({
        canInstall: false,
        kind: 'update-ready',
      }),
    )
    const card = findControl(document.body, '.client-dialog-card')
    expect(card.textContent).toContain('开发验证模式')
    expect(card.textContent).not.toContain('退出并安装')
    clickButton(document.body, '放弃更新')
    await dialog
    expect(desktop.updates.dismiss).toHaveBeenCalledExactlyOnceWith(
      'test-package',
    )
    expect(desktop.updates.install).not.toHaveBeenCalled()
  })
})

describe('desktop workspace', () => {
  it('opens the template and data form before the reusable print window', async () => {
    const { container, desktop } = await createFixture()
    const card = findControl<HTMLElement>(
      container,
      '[aria-labelledby="overview-recent"]',
    )
    const action = findControl<HTMLAnchorElement>(card, 'a[role="button"]')
    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    const picker = findControl<HTMLInputElement>(dialog, 'input[type="file"]')
    const input = findControl<HTMLTextAreaElement>(
      dialog,
      '#client-quick-input',
    )
    expect(input.value).toBe('{}')
    const template = {
      name: 'Label',
      pages: [{ elements: [], id: 'label' }],
      version: '1.0',
    }
    const file = Object.assign(
      new File([], 'label.json', { type: 'application/json' }),
      {
        text: async () => JSON.stringify(template),
      },
    )
    Object.defineProperty(picker, 'files', { value: [file] })
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() =>
      expect(
        findControl<HTMLInputElement>(dialog, '#client-quick-template').value,
      ).toBe('label.json'),
    )
    input.value = '[]'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('blur'))
    await nextTick()
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(desktop.print).not.toHaveBeenCalled()
    input.value = JSON.stringify({ data: '样'.repeat(2 * 1024 ** 2) })
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    clickButton(dialog, '下一步')
    await vi.waitFor(() =>
      expect(dialog.textContent).toContain('请减少输入数据'),
    )
    input.value = '{"name":"测试"}'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    clickButton(dialog, '下一步')
    await vi.waitFor(() =>
      expect(desktop.print).toHaveBeenCalledExactlyOnceWith(template, {
        name: '测试',
      }),
    )
    expect(document.querySelector('.client-dialog-card')).not.toBeNull()
    vi.mocked(desktop.print).mockResolvedValueOnce(queuedJob)
    clickButton(dialog, '下一步')
    await vi.waitFor(() => expect(card.textContent).toContain('已加入打印队列'))
  })

  it('reports an invalid template in the quick print form', async () => {
    const { container } = await createFixture()
    const card = findControl<HTMLElement>(
      container,
      '[aria-labelledby="overview-recent"]',
    )
    findControl<HTMLAnchorElement>(card, 'a[role="button"]').click()
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    const picker = findControl<HTMLInputElement>(dialog, 'input[type="file"]')
    const invalid = Object.assign(new File([], 'invalid.json'), {
      text: async () => 'invalid',
    })
    Object.defineProperty(picker, 'files', { value: [invalid] })
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() =>
      expect(dialog.querySelector('[role="alert"]')).not.toBeNull(),
    )
    expect(
      findControl<HTMLInputElement>(dialog, '#client-quick-template').value,
    ).toBe('')
  })

  it('refreshes system printers from the full-width footer action', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    await workspace.refreshPrinters()
    vi.mocked(desktop.listPrinters).mockClear()
    let finishRefresh: (value: typeof printers) => void = () => {}
    vi.mocked(desktop.listPrinters).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishRefresh = resolve
        }),
    )
    const card = findControl(container, '[aria-labelledby="overview-printers"]')
    const footer = findControl<HTMLElement>(card, '.t-card__footer-wrapper')
    const refresh = findControl<HTMLButtonElement>(footer, 'button')
    expect(footer.children).toHaveLength(1)
    expect(refresh.textContent?.trim()).toBe('刷新打印机')
    expect(refresh.tabIndex).toBe(0)
    refresh.click()
    await nextTick()
    expect(refresh.getAttribute('aria-busy')).toBe('true')
    expect(refresh.querySelector('.t-loading')).not.toBeNull()
    refresh.click()
    finishRefresh(printers)
    await vi.waitFor(() =>
      expect(refresh.getAttribute('aria-busy')).toBe('false'),
    )
    await vi.waitFor(() =>
      expect(desktop.listPrinters).toHaveBeenCalledExactlyOnceWith(true),
    )
    expect(router.currentRoute.value.name).toBe('overview')
  })

  it('opens the selected recent task from its single row action', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue(
      jobs.map((job) => {
        return { ...job, copies: 2, pages: 6 }
      }),
    )
    await workspace.refreshJobs()
    await nextTick()
    const list = findControl(container, '[aria-labelledby="overview-recent"]')
    const rows = list.querySelectorAll<HTMLTableRowElement>('table tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]?.textContent).toContain('Submitted Printer')
    expect(list.querySelector('table thead')?.textContent).toContain('提交时间')
    expect(
      Array.from(Array.from(rows[0]?.cells ?? []).slice(4, 6), (cell) =>
        cell.textContent?.trim(),
      ),
    ).toEqual(['6', '2'])
    // 最近任务已与其他概览卡片同构，表格承载在概览卡片内。
    expect(list.closest('.t-card')).not.toBeNull()
    rows[0]?.cells[1]?.click()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.name).toBe('history'),
    )
    await vi.waitFor(() =>
      expect(document.querySelector('#job-details-title')).not.toBeNull(),
    )
  })

  it('keeps authorization distinct from online connections and confirms revocation', async () => {
    const { container, desktop, interaction, workspace } = await createFixture()
    const trust = {
      account: 'Office',
      createdAt: 1000,
      id: 'trust-id',
      origin: 'https://office.example',
    }
    vi.mocked(desktop.serverInfo).mockResolvedValue({
      ...server,
      connections: 0,
      trusts: [trust],
    })
    vi.mocked(desktop.listJobs).mockResolvedValue([
      { ...queuedJob, source: 'web:trust-id' },
    ])
    await workspace.refresh()
    await nextTick()
    const service = findControl(
      container,
      '[aria-labelledby="overview-service"]',
    )
    expect(
      Array.from(service.querySelectorAll('dl > div'), (row) =>
        row.textContent?.replace(/\s+/g, ''),
      ),
    ).toEqual(['服务状态运行中', '在线连接0', '已配对网页1'])

    await workspace.dispatchMenuAction('connection')
    vi.mocked(interaction.dialog.confirm).mockResolvedValueOnce(false)
    await workspace.revokeTrust(trust.id)
    expect(desktop.revokeTrust).not.toHaveBeenCalled()
    vi.mocked(desktop.serverInfo).mockResolvedValue({
      ...server,
      connections: 0,
    })
    await workspace.revokeTrust(trust.id)
    expect(desktop.revokeTrust).toHaveBeenCalledWith(trust.id)
    expect(workspace.info.value?.trusts).toEqual([])
  })

  it('opens filtered jobs and searches only the available diagnostic entries', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    await workspace.dispatchMenuAction('job-issues')
    await nextTick()
    expect(router.currentRoute.value.name).toBe('history')
    expect(container.querySelector('tbody')?.textContent).toContain(
      'Failed Printer',
    )
    expect(container.querySelector('tbody')?.textContent).not.toContain(
      'Submitted Printer',
    )

    await workspace.viewPrinterJobs('Submitted Printer')
    await nextTick()
    expect(router.currentRoute.value.name).toBe('history')
    expect(container.querySelector('tbody')?.textContent).toContain(
      'Submitted Printer',
    )
    expect(container.querySelector('tbody')?.textContent).not.toContain(
      'Failed Printer',
    )

    vi.mocked(desktop.listLogs).mockImplementation(
      async (date = '2026-11-26') => {
        return {
          date,
          dates: ['2026-11-26'],
          dayBytes: date === '2026-11-26' ? 24 * 1024 * 1024 : 0,
          entries:
            date === '2026-11-26'
              ? [
                  '2026-11-26T00:00:00.000Z [info][service] 服务启动 url=ws://127.0.0.1',
                  '2026-11-26T00:00:01.000Z [info][connection] 网页连接 origin=https://office.example',
                ]
              : [],
          totalBytes: 45 * 1024 * 1024,
          truncated: date === '2026-11-26',
        }
      },
    )
    await workspace.viewLogs({
      kind: 'connection',
      search: 'https://office.example',
    })
    await nextTick()
    expect(container.textContent).toContain('所选日期占用 24 MiB')
    expect(container.textContent).toContain('日志文件合计 45 MiB')
    expect(container.textContent).toContain('仅加载所选日期最近 20 MiB')
    expect(router.currentRoute.value.name).toBe('logs')
    expect(container.querySelectorAll('[data-search-kind="log"]')).toHaveLength(
      1,
    )
    expect(container.textContent).toContain(
      '网页连接 origin=https://office.example',
    )
    await workspace.viewLogs({ date: '2000-01-01', kind: 'service' })
    expect(desktop.listLogs).toHaveBeenLastCalledWith('2000-01-01')
    const logEmpty = findControl<HTMLElement>(container, '.logs-table .t-empty')
    expect(logEmpty.querySelector('.t-empty__image svg')).not.toBeNull()
    expect(logEmpty.querySelector('.t-empty__title')?.textContent).toBe(
      '暂无日志',
    )
    expect(logEmpty.querySelector('.t-empty__description')).toBeNull()
    await workspace.viewLogs({ kind: 'service' })
    expect(container.querySelector('tbody')?.textContent).toContain('服务启动')
    expect(container.querySelector('tbody')?.textContent).not.toContain(
      '网页连接',
    )
    await workspace.viewLogs()
    expect(container.querySelectorAll('[data-search-kind="log"]')).toHaveLength(
      2,
    )
  })

  it('reloads the selected log date when navigating back to it', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    vi.mocked(desktop.listLogs).mockImplementation(
      async (date = '2026-11-26') => {
        return {
          date,
          dates: ['2026-11-26', '2026-11-25'],
          dayBytes: 10,
          entries: [date],
          totalBytes: 20,
          truncated: false,
        }
      },
    )
    await workspace.viewLogs({ date: '2026-11-25' })
    await workspace.viewLogs({ date: '2026-11-26' })
    expect(container.querySelector('tbody')?.textContent).toContain(
      '2026-11-26',
    )

    router.back()
    await vi.waitFor(() => {
      expect(vi.mocked(desktop.listLogs)).toHaveBeenLastCalledWith('2026-11-25')
      expect(container.querySelector('tbody')?.textContent).toContain(
        '2026-11-25',
      )
    })
  })

  it('keeps a successful printer refresh usable when printer settings cannot load', async () => {
    const { desktop, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    workspace.printerSettings.value = undefined
    vi.mocked(desktop.getPrinterSettings).mockRejectedValueOnce(
      new Error('Cannot read printer settings'),
    )

    await expect(workspace.refreshPrinters(true)).resolves.toEqual(printers)
    expect(workspace.printersStatus.value).toBe('ready')
    expect(workspace.error.value).toBe('Cannot read printer settings')
  })

  it('adds the same resource constraints to print sheets even with head attributes', () => {
    const html =
      '<html><head data-source="saved"><base href="https://example.test"><meta http-equiv="refresh" content="0"><style>section{color:black}</style></head><body><section data-print-sheet="1"><a href="https://example.test">Print content</a><iframe src="https://example.test"></iframe></section></body></html>'
    const source = serializePrintPreview(
      readPrintPreviewHtml(html),
      'body { margin: 0 }',
    )
    const preview = new DOMParser().parseFromString(source, 'text/html')

    expect(preview.head.firstElementChild?.getAttribute('http-equiv')).toBe(
      'Content-Security-Policy',
    )
    expect(preview.head.firstElementChild?.getAttribute('content')).toContain(
      "default-src 'none'",
    )
    expect(
      preview.querySelector(
        'base, iframe, meta[http-equiv="refresh"], a[href]',
      ),
    ).toBeNull()
    expect(preview.querySelector('[data-print-sheet="1"]')?.textContent).toBe(
      'Print content',
    )
  })

  it('requires both paths to enable TLS and retains them when disabling it', async () => {
    const { container, desktop, interaction, router, workspace } =
      await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const [, certificate, key] =
      container.querySelectorAll<HTMLInputElement>('input')
    expect(certificate.readOnly && key.readOnly).toBe(true)
    const toggle = findControl<HTMLElement>(container, '[role="switch"]')
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(certificate.placeholder).toBe('未选择证书')
    expect(key.placeholder).toBe('未选择私钥')
    expect(container.textContent).toContain('请先选择证书和私钥')
    toggle.click()
    await nextTick()
    expect(certificate.hasAttribute('readonly')).toBe(true)
    expect(key.hasAttribute('readonly')).toBe(true)
    expect(desktop.configure).not.toHaveBeenCalled()

    vi.mocked(desktop.selectTlsFile)
      .mockResolvedValueOnce('C:/tls/cert.pem')
      .mockResolvedValueOnce('C:/tls/key.pem')
    clickButton(container, '选择证书…')
    await vi.waitFor(() => expect(certificate.value).toBe('C:/tls/cert.pem'))
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(container.textContent).toContain('请先选择与当前证书匹配的私钥')
    clickButton(container, '选择私钥…')
    await vi.waitFor(() => {
      expect(key.value).toBe('C:/tls/key.pem')
      expect(toggle.getAttribute('aria-disabled')).toBe('false')
    })
    expect(container.textContent).not.toContain('请先选择与当前证书匹配的私钥')
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    vi.mocked(desktop.configure).mockResolvedValueOnce(null)
    toggle.click()
    await vi.waitFor(() =>
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(
        '未能启用 TLS。',
      ),
    )
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(certificate.value).toBe('C:/tls/cert.pem')
    expect(key.value).toBe('C:/tls/key.pem')
    toggle.click()
    await vi.waitFor(() =>
      expect(toggle.getAttribute('aria-checked')).toBe('true'),
    )

    toggle.click()
    const request = interaction.dialog.request.value
    if (request?.kind !== 'notice') {
      throw new Error('Missing TLS disable confirmation')
    }
    interaction.dialog.complete(request.id, true)
    await vi.waitFor(() =>
      expect(toggle.getAttribute('aria-checked')).toBe('false'),
    )
    expect(workspace.savedConfig.value).toEqual({
      ...server.config,
      certificatePath: 'C:/tls/cert.pem',
      keyPath: 'C:/tls/key.pem',
    })
  })

  it('clears just the selected path and confirms first if TLS is enabled', async () => {
    const { container, desktop, interaction, router, workspace } =
      await createFixture()
    workspace.savedConfig.value = {
      ...server.config,
      certificatePath: 'C:/tls/cert.pem',
      keyPath: 'C:/tls/key.pem',
      tlsEnabled: true,
    }
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const clear = () =>
      findControl<HTMLButtonElement>(
        container,
        '[aria-label="清除证书路径"]',
      ).click()
    clear()
    const request = interaction.dialog.request.value
    if (request?.kind !== 'notice') {
      throw new Error('Missing TLS clear confirmation')
    }
    expect(desktop.configure).not.toHaveBeenCalled()
    interaction.dialog.complete(request.id, true)
    await vi.waitFor(() =>
      expect(workspace.savedConfig.value).toEqual({
        ...server.config,
        keyPath: 'C:/tls/key.pem',
      }),
    )
    findControl<HTMLButtonElement>(
      container,
      '[aria-label="清除私钥路径"]',
    ).click()
    await vi.waitFor(() =>
      expect(workspace.savedConfig.value).toEqual(server.config),
    )
    expect(interaction.dialog.request.value).toBeUndefined()
  })

  it('opens generated trust material from a guide that stays open and requires deletion before regeneration', async () => {
    const { container, desktop, interaction, router, workspace } =
      await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const info = workspace.info.value
    if (!info) {
      throw new Error('Missing running listener')
    }
    const config = {
      ...info.config,
      certificatePath: 'C:/tls/server.pem',
      keyPath: 'C:/tls/server-key.pem',
      rootCertificatePath: 'C:/tls/print-studio-root.crt',
    }
    vi.mocked(desktop.generateTlsCertificate).mockImplementationOnce(
      async () => {
        vi.mocked(desktop.serverInfo).mockResolvedValue({
          ...info,
          config,
          generatedTls: { count: 2, guide: 'root-and-directory', inUse: true },
        })
        return { ...info, config }
      },
    )
    clickButton(container, '生成证书')
    await vi.waitFor(() => {
      expect(workspace.savedConfig.value).toEqual(config)
      expect(interaction.dialog.request.value).toMatchObject({
        guide: 'root-and-directory',
        kind: 'tls-certificate-guide',
        source: 'generated',
        tlsEnabled: false,
      })
      expect(container.textContent).toContain('print-studio-root.crt')
    })
    vi.mocked(desktop.openGeneratedTlsLocation).mockResolvedValueOnce(false)
    clickButton(container, '打开根证书')
    await vi.waitFor(() => {
      expect(desktop.openGeneratedTlsLocation).toHaveBeenCalledWith(
        'certificate',
      )
      expect(container.textContent).toContain('系统未能打开根证书')
    })
    clickButton(container, '打开证书所在文件夹')
    await vi.waitFor(() =>
      expect(desktop.openGeneratedTlsLocation).toHaveBeenCalledWith(
        'directory',
      ),
    )
    expect(interaction.dialog.request.value?.kind).toBe('tls-certificate-guide')
    clickButton(container, '关闭')
    await nextTick()
    expect(container.textContent).not.toContain('生成证书')
    expect(container.textContent).not.toContain('选择证书…')
    expect(container.querySelector('[aria-label="清除私钥路径"]')).toBeNull()

    const guideButton = findControl<HTMLButtonElement>(
      container,
      'button[aria-label="证书信任指南"]',
    )
    const field = guideButton.closest('[data-component="settings-item"]')
    const label = field?.querySelector('span[id]')
    expect(label?.textContent).toBe('TLS 证书路径')
    expect(label?.parentElement?.contains(guideButton)).toBe(true)
    expect(field?.querySelector('input')?.getAttribute('aria-labelledby')).toBe(
      label?.id,
    )
    await vi.waitFor(() => expect(guideButton.disabled).toBe(false))
    guideButton.click()
    await nextTick()
    expect(interaction.dialog.request.value?.kind).toBe('tls-certificate-guide')
    clickButton(container, '关闭')
    await vi.waitFor(() =>
      expect(interaction.dialog.request.value).toBeUndefined(),
    )

    clickButton(container, '删除生成的证书')
    const confirmation = interaction.dialog.request.value
    expect(confirmation).toMatchObject({
      kind: 'notice',
      message: expect.stringContaining('2 组证书和私钥'),
    })
    expect(desktop.deleteGeneratedTlsCertificates).not.toHaveBeenCalled()
    vi.mocked(desktop.deleteGeneratedTlsCertificates).mockImplementationOnce(
      async () => {
        vi.mocked(desktop.serverInfo).mockResolvedValue({
          ...info,
          generatedTls: { count: 0, inUse: false },
        })
        return { complete: true, config: info.config }
      },
    )
    if (!confirmation) {
      throw new Error('Missing certificate deletion confirmation')
    }
    interaction.dialog.complete(confirmation.id, true)
    await vi.waitFor(() => {
      expect(workspace.savedConfig.value).toEqual(info.config)
      expect(container.textContent).toContain('生成证书')
    })
    expect(desktop.generateTlsCertificate).toHaveBeenCalledTimes(1)
  })

  it('explains the disabled TLS switch and blocks deletion of generated files that a remote listener uses', async () => {
    const { container, desktop, interaction, router, workspace } =
      await createFixture()
    workspace.savedConfig.value = {
      ...server.config,
      certificatePath: 'server.pem',
      host: '192.0.2.48',
      keyPath: 'server-key.pem',
      tlsEnabled: true,
    }
    vi.mocked(desktop.serverInfo).mockResolvedValue({
      ...server,
      config: workspace.savedConfig.value,
      generatedTls: { count: 1, inUse: true },
    })
    await workspace.refresh()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const toggle = findControl<HTMLElement>(container, '[role="switch"]')
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(toggle.tabIndex).toBe(0)
    const descriptionId = toggle.getAttribute('aria-describedby')
    expect(document.getElementById(descriptionId ?? '')?.textContent).toContain(
      '非本机监听必须启用 TLS',
    )
    toggle.click()
    clickButton(container, '删除生成的证书')
    expect(interaction.dialog.request.value).toBeUndefined()
    expect(desktop.configure).not.toHaveBeenCalled()
    expect(desktop.deleteGeneratedTlsCertificates).not.toHaveBeenCalled()
  })

  it('reports connection changes via messages except for TLS section errors', async () => {
    const { container, desktop, interaction, router } = await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const sections = container.querySelectorAll<HTMLElement>(
      '[data-component="settings-section"]',
    )
    const [, listener, tls] = sections
    const alert = (section: HTMLElement) =>
      section.querySelector('[role="alert"]')?.textContent

    vi.mocked(desktop.selectTlsFile)
      .mockRejectedValueOnce(new Error('Picker unavailable'))
      .mockResolvedValueOnce('C:/tls/incorrect.pem')
    clickButton(tls, '选择证书…')
    await vi.waitFor(() => expect(alert(tls)).toContain('无法打开文件选择器'))
    expect(desktop.configure).not.toHaveBeenCalled()

    vi.mocked(desktop.configure).mockResolvedValueOnce(null)
    clickButton(tls, '选择证书…')
    await vi.waitFor(() => expect(alert(tls)).toContain('未能应用证书'))
    expect(alert(tls)).not.toContain('端口')

    vi.mocked(desktop.configure).mockResolvedValueOnce(null)
    findControl<HTMLInputElement>(listener, 'input').click()
    const request = interaction.dialog.request.value
    if (request?.kind !== 'listener') {
      throw new Error('Missing listener editor')
    }
    interaction.dialog.complete(request.id, { host: '127.0.0.1', port: 17891 })
    await vi.waitFor(() =>
      expect(errorMessages()).toContain('未能更新监听地址和端口'),
    )
    expect(alert(tls)).toContain('未能应用证书')

    findControl<HTMLButtonElement>(
      tls,
      '[role="alert"] button[aria-label="关闭提示"]',
    ).click()
    await vi.waitFor(() => expect(alert(tls)).toBeUndefined())
    expect(alert(listener)).toBeUndefined()
  })

  it('rejects non-loopback endpoints before submitting when TLS is disabled', async () => {
    const { container, desktop, interaction, router } = await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    const endpoint = findControl<HTMLInputElement>(
      container,
      'input[aria-haspopup="dialog"]',
    )
    endpoint.click()
    const request = interaction.dialog.request.value
    if (request?.kind !== 'listener') {
      throw new Error('Missing listener editor')
    }
    interaction.dialog.complete(request.id, { host: '192.0.2.1', port: 17891 })
    await vi.waitFor(() =>
      expect(errorMessages()).toContain('非本机监听必须启用 TLS'),
    )
    expect(desktop.configure).not.toHaveBeenCalled()
    expect(endpoint.value).toBe('127.0.0.1:17890')
  })

  it('restores the saved timeout after invalid input and applies valid input', async () => {
    const { container, desktop, router } = await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'general' } })
    const timeout = await vi.waitFor(() => {
      const inputs = container.querySelectorAll<HTMLInputElement>(
        'input[inputmode="numeric"]',
      )
      const input = Array.from(inputs).find((candidate) => {
        const labelId = candidate.getAttribute('aria-labelledby')
        return (
          !!labelId &&
          candidate.ownerDocument
            .getElementById(labelId)
            ?.textContent?.trim() === '渲染超时'
        )
      })
      if (!input) {
        throw new Error('Missing render timeout field')
      }
      return input
    })
    timeout.focus()
    timeout.value = '65000abc'
    timeout.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    timeout.blur()
    await vi.waitFor(() =>
      expect(errorMessages()).toContain(
        '超时必须是 1–2147483647 毫秒之间的整数',
      ),
    )
    expect(timeout.value).toBe(String(printPreferences.renderTimeoutMs))
    expect(desktop.setPrintPreferences).not.toHaveBeenCalled()
    timeout.focus()
    timeout.value = '65000'
    timeout.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    timeout.blur()
    await vi.waitFor(() =>
      expect(desktop.setPrintPreferences).toHaveBeenCalledExactlyOnceWith({
        ...printPreferences,
        renderTimeoutMs: 65000,
      }),
    )
    expect(timeout.hasAttribute('aria-invalid')).toBe(false)
  })

  it('reports listener tests via message and applies a confirmed endpoint without saving', async () => {
    const { container, desktop, interaction, router, workspace } =
      await createFixture()
    await router.push({ name: 'configuration', query: { tab: 'connection' } })
    clickButton(container, '测试监听')
    await vi.waitFor(() =>
      expect(
        Array.from(
          document.querySelectorAll('.t-message.t-is-success'),
          (message) => message.textContent,
        ),
      ).toContain('当前监听端口可从本机连接'),
    )
    expect(container.textContent).not.toContain('当前监听端口可从本机连接')
    expect(desktop.configure).not.toHaveBeenCalled()
    findControl<HTMLInputElement>(
      container,
      'input[aria-haspopup="dialog"]',
    ).click()
    const request = interaction.dialog.request.value
    if (request?.kind !== 'listener') {
      throw new Error('Missing listener editor')
    }
    interaction.dialog.complete(request.id, { host: '127.0.0.1', port: 17891 })
    await vi.waitFor(() =>
      expect(workspace.savedConfig.value?.port).toBe(17891),
    )
    expect(desktop.configure).toHaveBeenCalledWith({
      ...server.config,
      port: 17891,
    })
    expect(container.textContent).not.toContain('保存配置')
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
  it('coalesces queue changes while the workspace snapshot is in flight', async () => {
    const { desktop, workspace } = await createFixture()
    await workspace.refreshJobs()
    const list = vi.mocked(desktop.listJobs)
    const stats = vi.mocked(desktop.getJobStatistics)
    const calls = list.mock.calls.length
    const statisticsCalls = stats.mock.calls.length
    let finish!: (jobs: DesktopJob[]) => void
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const notify = vi.mocked(desktop.onJobsChanged).mock.calls[0]?.[0]
    expect(notify).toBeDefined()
    notify?.()
    for (let index = 0; index < 30; index++) {
      notify?.()
    }
    expect(list).toHaveBeenCalledTimes(calls + 1)
    expect(stats).toHaveBeenCalledTimes(statisticsCalls + 1)
    finish([])
    await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(calls + 2))
    expect(stats).toHaveBeenCalledTimes(statisticsCalls + 2)
  })

  it('inspects driver reports and clears a removed selection without retargeting printing', async () => {
    const { container, desktop, router, workspace } = await createFixture()
    const viewLogs = vi
      .spyOn(workspace, 'viewLogs')
      .mockResolvedValue(undefined)
    const labelPrinter = {
      description: 'Front desk',
      displayName: 'Label printer',
      isDefault: false,
      name: 'labels',
      options: {
        'color-supported': 'false',
        'printer-state-reasons': 'media-empty-warning',
        'sides-supported': 'one-sided',
      },
    }
    vi.mocked(desktop.listPrinters).mockResolvedValue([
      labelPrinter,
      ...printers,
    ])
    await workspace.showPrinters()
    expect(workspace.selectedPrinter.value).toBe('office')
    findControl<HTMLButtonElement>(
      container,
      '[data-search-value="labels"]',
    ).click()
    await nextTick()
    expect(container.textContent).toContain('黑白 · 单面')
    expect(container.textContent).toContain('请检查纸盒和介质')
    clickButton(container, '设为默认')
    await vi.waitFor(() =>
      expect(workspace.printerSettings.value?.defaultPrinter).toBe('labels'),
    )
    clickButton(container, '诊断日志')
    expect(viewLogs).toHaveBeenCalledWith({ search: 'labels' })
    clickButton(container, '关联任务')
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query.printer).toBe('labels'),
    )
    await workspace.showPrinters()
    vi.mocked(desktop.listPrinters).mockResolvedValue(printers)
    clickButton(container, '刷新打印机')
    await vi.waitFor(() => expect(workspace.selectedPrinter.value).toBe(''))
    expect(container.textContent).toContain('默认打印机「labels」不可用')
    expect(container.textContent).not.toContain('打印测试页')
  })
  it('prints a test page silently with default options on the selected printer', async () => {
    const { desktop, workspace } = await createFixture()
    vi.mocked(desktop.submit).mockResolvedValueOnce(queuedJob)
    workspace.selectedPrinter.value = 'office'
    await workspace.printTestPage()
    expect(desktop.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        copies: 1,
        document: expect.objectContaining({ pages: [expect.any(Object)] }),
        input: {},
        options: { mode: 'silent' },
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
      container.querySelector('[aria-labelledby="overview-recent"]')
        ?.textContent,
    ).toContain('暂无任务')
  })

  it('keeps queue state filters and history filters in sync with row labels', async () => {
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
    await workspace.dispatchMenuAction('queue')
    await nextTick()
    const state = (key: string) =>
      findControl<HTMLElement>(container, `[data-job-state-filter="${key}"]`)
    const ids = () =>
      Array.from(container.querySelectorAll<HTMLElement>('tr[data-job-id]'))
        .map((row) => row.dataset.jobId)
        .sort()
    expect(state('all').textContent).toContain('4')
    expect(state('running').textContent).toContain('2')
    expect(state('waiting').textContent).toContain('1')
    expect(state('paused').textContent).toContain('1')
    state('running').click()
    await nextTick()
    expect(ids()).toEqual(['rendering', 'submitting'])
    expect(
      findControl<HTMLInputElement>(state('running'), 'input').checked,
    ).toBe(true)
    expect(container.querySelectorAll('[role="progressbar"]')).toHaveLength(2)
    for (const row of container.querySelectorAll('tr[data-job-id]')) {
      expect(row.querySelector('.t-tag')?.textContent).toContain('执行中')
    }
    state('paused').click()
    await nextTick()
    expect(ids()).toEqual(['paused'])
    expect(
      container.querySelector('[data-job-id="paused"]')?.textContent,
    ).toContain('已暂停')

    await workspace.dispatchMenuAction('history')
    await nextTick()
    expect(ids()).toEqual(['canceled', 'failed', 'submitted', 'unknown'])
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
        status: index < 6 ? 'failed' : 'submitted',
        updatedAt: 2000 + ((index * 7) % 12),
      }
    })
    vi.mocked(desktop.listJobs).mockResolvedValue(records)
    await workspace.dispatchMenuAction('history')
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
    // 状态排序按列表语义分组，同状态内以提交时间倒序稳定排列。
    await sortHeader('状态', 'asc')
    expect(visible().slice(0, 6)).toEqual([
      'sort-11',
      'sort-10',
      'sort-09',
      'sort-08',
      'sort-07',
      'sort-06',
    ])
    expect(container.textContent).toContain('已选择 1 项')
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

  it('distinguishes an empty queue, an empty category and an unmatched search', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([])
    await workspace.dispatchMenuAction('queue')
    await nextTick()
    const empty = findControl<HTMLElement>(container, '[data-job-empty]')
    expect(empty.querySelector('.t-empty__title')?.textContent).toBe(
      '尚未提交任何任务',
    )
    expect(empty.querySelector('.t-empty__description')).toBeNull()
    expect(empty.querySelector('button')).toBeNull()

    vi.mocked(desktop.listJobs).mockResolvedValue(
      jobs.filter((job) => job.status !== 'queued'),
    )
    await workspace.refreshJobs()
    await nextTick()
    expect(empty.querySelector('.t-empty__title')?.textContent).toBe(
      '队列暂时为空',
    )

    vi.mocked(desktop.listJobs).mockResolvedValue([
      queuedJob,
      {
        ...queuedJob,
        id: 'running-job',
        printerName: 'Office',
        status: 'rendering',
      },
    ])
    await workspace.refreshJobs()
    const search = findControl<HTMLInputElement>(
      container,
      'input[type=search]',
    )
    const queue = findControl<HTMLElement>(container, '[data-job-list]')
    const state = (key: string) =>
      findControl<HTMLElement>(queue, `[data-job-state-filter="${key}"]`)
    const searchFor = async (value: string) => {
      search.value = value
      search.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
    }
    const emptyTitle = () =>
      queue.querySelector('[data-job-empty] .t-empty__title')?.textContent

    await searchFor('Queue Printer')
    expect(queue.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    state('paused').click()
    await nextTick()
    expect(search.value).toBe('Queue Printer')
    expect(emptyTitle()).toBe('当前分类没有任务')
    clickButton(queue, '查看全部状态')
    await nextTick()
    expect(search.value).toBe('Queue Printer')
    expect(findControl<HTMLInputElement>(state('all'), 'input').checked).toBe(
      true,
    )

    state('all').dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    await searchFor('nothing matches')
    expect(emptyTitle()).toBe('没有找到匹配的任务')
    clickButton(queue, '清空搜索')
    await nextTick()
    expect(search.value).toBe('')
    expect(state('waiting').classList.contains('t-is-checked')).toBe(true)
    expect(queue.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(document.activeElement).toBe(search)
  })

  it('refreshes the visible queue and stops polling after leaving the page', async () => {
    const { container, desktop, workspace } = await createFixture()
    const listJobs = vi.mocked(desktop.listJobs)
    const visibility = vi
      .spyOn(document, 'hidden', 'get')
      .mockReturnValue(false)
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    try {
      await workspace.dispatchMenuAction('queue')
      await nextTick()
      listJobs.mockClear()
      listJobs.mockResolvedValue([{ ...queuedJob, status: 'rendering' }])
      await vi.advanceTimersByTimeAsync(15_000)
      expect(listJobs).toHaveBeenCalledTimes(1)
      expect(
        container.querySelector(
          '[data-job-id="queued-job"] [role="progressbar"]',
        ),
      ).not.toBeNull()

      visibility.mockReturnValue(true)
      await vi.advanceTimersByTimeAsync(15_000)
      expect(listJobs).toHaveBeenCalledTimes(1)

      let finishRefresh: (value: DesktopJob[]) => void = () => {}
      const refresh = new Promise<DesktopJob[]>((resolve) => {
        finishRefresh = resolve
      })
      listJobs.mockReturnValueOnce(refresh)
      clickButton(container, '刷新')
      await nextTick()
      expect(container.querySelector('header')?.textContent).toContain(
        '刷新中…',
      )
      expect(listJobs).toHaveBeenCalledTimes(2)
      finishRefresh([queuedJob])
      await refresh
      await vi.advanceTimersByTimeAsync(0)
      expect(container.querySelector('header')?.textContent).toContain('更新于')
      expect(container.querySelector('header')?.textContent).not.toContain(
        '刷新中…',
      )

      await workspace.dispatchMenuAction('history')
      await nextTick()
      visibility.mockReturnValue(false)
      listJobs.mockClear()
      await vi.advanceTimersByTimeAsync(15_000)
      expect(listJobs).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
      visibility.mockRestore()
    }
  })

  it('shows actionable history empty, filtered and unavailable states', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.listJobs).mockResolvedValue([])
    await workspace.dispatchMenuAction('history')
    await nextTick()
    let empty = findControl<HTMLElement>(container, '[data-job-empty]')
    expect(empty.querySelector('.t-empty__title')?.textContent).toBe('暂无任务')
    expect(empty.querySelector('.t-empty__description')).toBeNull()
    expect(container.querySelector('[data-job-list] footer')).toBeNull()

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
    expect(empty.querySelector('.t-empty__description')).toBeNull()
    expect(container.querySelector('[data-job-list] footer')).toBeNull()
    expect(
      empty
        .querySelector('button')
        ?.classList.contains('t-button--variant-outline'),
    ).toBe(true)
    clickButton(empty, '清除筛选')
    await nextTick()
    expect(search.value).toBe('')
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(2)
    expect(
      container.querySelector('[data-job-list] footer')?.textContent,
    ).toContain('已提交表示系统已接收任务')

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
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(2)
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
      expect(desktop.actOnJob).toHaveBeenCalledWith('remove', 'canceled-job')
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
    await workspace.dispatchMenuAction('job-issues')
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
    const remove = findControl<HTMLButtonElement>(
      danger,
      '[data-action-id="job-batch-remove"]',
    )
    expect(toolbar.textContent).not.toContain('取消任务')
    expect(danger.textContent).toContain('删除后无法恢复')
    expect(remove.classList.contains('t-button--theme-danger')).toBe(true)
    expect(remove.classList.contains('t-button--variant-outline')).toBe(true)
    remove.click()
    await vi.waitFor(() => {
      expect(interaction.dialog.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmLabel: '删除记录',
          message: expect.stringContaining('无法确认是否已出纸'),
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
      expect(desktop.actOnJob).toHaveBeenCalledWith('remove', 'unknown-job')
    })
  })

  it('refreshes only the connection snapshot on a server event', async () => {
    const { desktop, workspace } = await createFixture()
    await vi.waitFor(() => {
      expect(workspace.serviceStatus.value).toBe('running')
      expect(workspace.jobsStatus.value).toBe('ready')
    })

    const jobReads = vi.mocked(desktop.listJobs).mock.calls.length
    const trust = {
      account: 'Alice',
      createdAt: 1000,
      id: 'new-trust',
      origin: 'https://app.example.com',
    }
    vi.mocked(desktop.serverInfo).mockResolvedValueOnce({
      ...server,
      trusts: [trust],
    })
    const listener = vi.mocked(desktop.onServerChanged).mock.calls[0]?.[0]
    if (!listener) {
      throw new Error('Server change listener was not registered')
    }
    listener()
    await vi.waitFor(() =>
      expect(workspace.info.value?.trusts).toEqual([trust]),
    )
    expect(desktop.listJobs).toHaveBeenCalledTimes(jobReads)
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

  it('shows the occupied port in connection settings and clears it after reconnecting', async () => {
    const { container, desktop, router, workspace } = await createFixture(true)
    await vi.waitFor(() =>
      expect(workspace.serviceStatus.value).toBe('unavailable'),
    )
    await workspace.dispatchMenuAction('connection-settings')
    expect(router.currentRoute.value.query.tab).toBe('connection')
    expect(container.textContent).toContain('端口 17890 已被占用')
    expect(workspace.savedConfig.value).toEqual(server.config)
    expect(errorMessages()).not.toContain('端口 17890 已被占用')

    vi.mocked(desktop.serverInfo).mockResolvedValue(server)
    clickButton(container, '重新连接')
    await vi.waitFor(() =>
      expect(workspace.serviceStatus.value).toBe('running'),
    )
    expect(desktop.reconnect).toHaveBeenCalledOnce()
    expect(container.textContent).not.toContain('端口 17890 已被占用')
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

  it('keeps only the latest job detail response and reports failures', async () => {
    const { desktop, workspace } = await createFixture()
    const [first, second] = jobs
    if (!first || !second) {
      throw new Error('Job fixtures are missing')
    }
    const pending: ((value: DesktopJobDetail | null) => void)[] = []
    vi.mocked(desktop.getJobDetail).mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve)
        }),
    )
    const stale = workspace.refreshJobDetail(first.id)
    const latest = workspace.refreshJobDetail(second.id)
    expect(workspace.jobDetailStatus.value).toBe('loading')
    pending[1]?.({ attempts: [], events: [], job: second })
    pending[0]?.({ attempts: [], events: [], job: first })
    expect(await latest).toBe(true)
    expect(await stale).toBe(false)
    expect(workspace.jobDetail.value?.job.id).toBe(second.id)
    expect(workspace.jobDetailStatus.value).toBe('ready')

    workspace.clearJobDetail()
    expect(workspace.jobDetail.value).toBeNull()
    expect(workspace.jobDetailStatus.value).toBe('idle')

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(desktop.getJobDetail).mockRejectedValueOnce(new Error('gone'))
    expect(await workspace.refreshJobDetail(first.id)).toBe(false)
    expect(workspace.jobDetailStatus.value).toBe('unavailable')
    error.mockRestore()
  })

  it('keeps list filters and open details when a live task changes phase', async () => {
    const { container, desktop, workspace } = await createFixture()
    const live: DesktopJob = {
      ...queuedJob,
      id: 'live-job',
      name: 'Live packing list',
      printerName: 'office',
      startedAt: 1200,
      status: 'rendering',
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([live, ...jobs])
    await workspace.dispatchMenuAction('queue')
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
    expect(dialog.querySelector('.t-drawer__header .t-tag')?.textContent).toBe(
      '已提交',
    )
    expect(search.value).toBe('packing')
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(0)
    expect(container.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('restores focus to the row action button after dismissing the menu or details', async () => {
    const { container, workspace } = await createFixture()
    await workspace.dispatchMenuAction('queue')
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

  it('shows only positive history results as proportional segments', async () => {
    const { container, desktop, workspace } = await createFixture()
    vi.mocked(desktop.getJobStatistics).mockResolvedValue({
      averageDurationMs: 2700,
      canceled: 2,
      failed: 2,
      submitted: 1,
      total: 6,
      unknown: 0,
    })
    await workspace.refreshJobs()
    await workspace.dispatchMenuAction('history')
    await nextTick()

    const summary = findControl(container, '[aria-label="任务统计"]')
    const legend = findControl(summary, '[aria-label="执行结果分布"]')
    const segments = () =>
      Array.from(
        summary.querySelectorAll<HTMLElement>('[data-job-result-segment]'),
        (segment) => [segment.dataset.jobResultSegment, segment.style.flexGrow],
      )
    expect(segments()).toEqual([
      ['submitted', '1'],
      ['failed', '2'],
      ['canceled', '2'],
    ])
    expect(legend.textContent).toMatch(/结果未知\s*0/u)
    expect(summary.textContent).toMatch(/累计任务\s*6/u)
    expect(summary.textContent).toMatch(/平均耗时\s*2\.7 秒/u)

    vi.mocked(desktop.getJobStatistics).mockResolvedValue({
      canceled: 0,
      failed: 0,
      submitted: 0,
      total: 0,
      unknown: 0,
    })
    await workspace.refreshJobs()
    await nextTick()
    expect(segments()).toEqual([])
    expect(summary.textContent).toMatch(/累计任务\s*0/u)
    expect(summary.textContent).not.toContain('平均耗时')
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
    await nextTick()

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
    clickButton(reprintable, '重打')
    await vi.waitFor(() => {
      expect(interaction.dialog.confirm).toHaveBeenCalled()
      expect(desktop.reprintJob).toHaveBeenCalledWith(
        'reprint',
        target.id,
        undefined,
      )
    })

    const missing = findControl<HTMLElement>(
      container,
      '[data-job-id="missing"]',
    )
    clickButton(missing, '重打')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    expect(dialog.textContent).toContain('原打印机已不在系统列表中')
    expect(desktop.reprintJob).toHaveBeenCalledTimes(1)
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
        return {
          ...queuedJob,
          createdAt: 2000 + index,
          id: String(index),
          status: 'submitted' as const,
        }
      }),
      target,
    ])
    await workspace.dispatchMenuAction('history')
    await nextTick()
    expect(
      container.querySelector('[data-search-value="old-record"]'),
    ).toBeNull()
    workspace.requestedJobId.value = target.id
    const drawer = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.job-details-drawer'),
    )
    clickButton(drawer, '重新打印')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    const copies = findControl<HTMLInputElement>(
      dialog,
      'input[name=job-copies]',
    )
    copies.value = '3'
    copies.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    clickButton(dialog, '确认打印')
    await vi.waitFor(() =>
      expect(desktop.reprintJob).toHaveBeenCalledWith('reprint', target.id, {
        copies: 3,
        printerName: target.printerName,
      }),
    )
  })

  it('keeps print warnings inside collapsed details and groups linked attempts in the timeline', async () => {
    const { desktop, workspace } = await createFixture()
    const job: DesktopJob = {
      ...queuedJob,
      id: 'details-warnings',
      status: 'submitted',
      warnings: ['Printer used fallback paper size'],
    }
    vi.mocked(desktop.listJobs).mockResolvedValue([job])
    const detail: DesktopJobDetail = {
      attempts: [
        {
          attemptNumber: 1,
          copies: 1,
          finishedAt: 2000,
          hasArtifact: true,
          id: 'attempt',
          jobId: job.id,
          printerName: job.printerName,
          startedAt: 1000,
          status: 'submitted',
          warnings: job.warnings,
        },
      ],
      events: [
        {
          actor: 'system',
          eventType: 'queued',
          id: 0,
          jobId: job.id,
          timestamp: 500,
        },
        {
          actor: 'system',
          attemptId: 'attempt',
          eventType: 'rendering',
          id: 1,
          jobId: job.id,
          timestamp: 1000,
        },
        {
          actor: 'system',
          attemptId: 'attempt',
          eventType: 'submitted',
          id: 2,
          jobId: job.id,
          timestamp: 2000,
        },
      ],
      job,
    }
    vi.mocked(desktop.getJobDetail).mockResolvedValue(detail)
    await workspace.dispatchMenuAction('history')
    workspace.requestedJobId.value = job.id
    const drawer = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.job-details-drawer'),
    )
    const taskPanel = findControl(drawer, '#job-panel-task')
    expect(drawer.querySelector('.t-alert')).toBeNull()
    const technical = findControl<HTMLDetailsElement>(taskPanel, 'details')
    expect(technical.open).toBe(false)
    expect(technical.querySelector('summary')?.textContent).toContain(
      '1 条打印警告',
    )
    expect(technical.textContent).toContain(job.warnings[0])
    await vi.waitFor(() =>
      expect(workspace.jobDetailStatus.value).toBe('ready'),
    )
    findControl<HTMLButtonElement>(drawer, '#job-tab-history').click()
    await nextTick()
    const timeline = findControl(drawer, '.t-timeline')
    expect(timeline.querySelectorAll('details')).toHaveLength(1)
    const current = findControl(timeline, '.t-timeline-item')
    expect(current.textContent).toContain('当前状态')
    expect(
      current.querySelector('.t-timeline-item__dot--success svg'),
    ).not.toBeNull()
    const completedPhase = timeline.querySelectorAll('.t-timeline-item')[1]
    expect(completedPhase.textContent).toContain('渲染 已完成')
    expect(
      timeline.querySelectorAll('.t-timeline-item')[2].textContent,
    ).toContain('等待 已完成')
    expect(
      completedPhase.querySelector('.t-timeline-item__dot--success svg'),
    ).not.toBeNull()
    const attempt = findControl<HTMLDetailsElement>(current, 'details')
    expect(attempt.open).toBe(false)
    expect(attempt.querySelector('summary')?.textContent).not.toContain(
      '第 1 次',
    )
    attempt.open = true
    expect(attempt.querySelector('button')?.textContent?.trim()).toBe(
      '查看渲染产物',
    )
    expect(drawer.textContent).not.toContain('已提交表示系统已接收任务')

    vi.mocked(desktop.getJobDetail).mockResolvedValue({
      ...detail,
      attempts: [
        {
          ...detail.attempts[0],
          hasArtifact: false,
          id: 'interrupted',
          startedAt: 500,
          status: 'interrupted',
          warnings: [],
        },
        { ...detail.attempts[0], attemptNumber: 2 },
      ],
    })
    await workspace.refreshJobDetail(job.id)
    await nextTick()
    const summaries = [...timeline.querySelectorAll('summary')]
    expect(summaries.map((summary) => summary.textContent?.trim())).toEqual([
      '第 2 次执行详情 1 条打印警告',
      '第 1 次执行详情',
    ])

    const failedJob: DesktopJob = { ...job, status: 'failed' }
    vi.mocked(desktop.getJobDetail).mockResolvedValue({
      attempts: [{ ...detail.attempts[0], status: 'failed' }],
      events: [detail.events[1], { ...detail.events[2], eventType: 'failed' }],
      job: failedJob,
    })
    vi.mocked(desktop.listJobs).mockResolvedValue([failedJob])
    await workspace.refreshJobs()
    await workspace.refreshJobDetail(job.id)
    await nextTick()
    const failedNodes = timeline.querySelectorAll('.t-timeline-item')
    expect(
      failedNodes[0].querySelector('.t-timeline-item__dot--error svg'),
    ).not.toBeNull()
    expect(failedNodes[1].textContent).toContain('渲染 未完成')
    expect(
      failedNodes[1].querySelector('.t-timeline-item__dot--default svg'),
    ).not.toBeNull()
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
    await workspace.dispatchMenuAction('history')
    await vi.waitFor(() => expect(workspace.printersStatus.value).toBe('ready'))
    await vi.waitFor(() =>
      expect(container.textContent).toContain('当前设备无此打印机'),
    )
    expect(container.textContent).toContain('Removed Printer')
    clickButton(container, '重试')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    expect(dialog.textContent).toContain('原打印机已不在系统列表中')
    const retry = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '确认打印',
    )
    expect(retry?.disabled).toBe(true)
    expect(desktop.reprintJob).not.toHaveBeenCalled()

    findControl<HTMLInputElement>(dialog, '.t-select input').click()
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
      expect(desktop.reprintJob).toHaveBeenCalledWith('retry', target.id, {
        copies: 1,
        printerName: 'office',
      }),
    )
    await vi.waitFor(() => expect(workspace.jobsBusy.value).toBe(false))
    clickButton(
      findControl<HTMLElement>(document.body, '.job-details-drawer'),
      '重新打印',
    )
    const nextDialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    vi.mocked(desktop.listPrinters).mockResolvedValue([])
    await workspace.refreshPrinters(true)
    await nextTick()
    expect(nextDialog.textContent).toContain('系统中没有可用的打印机')
    expect(
      Array.from(nextDialog.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === '确认打印',
      )?.disabled,
    ).toBe(true)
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
    expect(desktop.reprintJob).toHaveBeenCalledTimes(1)
    expect(desktop.reprintJob).toHaveBeenCalledWith(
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
    expect(desktop.reprintJob).toHaveBeenCalledTimes(1)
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
    expect(desktop.reprintJob).not.toHaveBeenCalled()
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
    await workspace.dispatchMenuAction('history')
    await workspace.refreshPrinters(true)
    workspace.requestedJobId.value = target.id
    const drawer = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.job-details-drawer'),
    )
    clickButton(drawer, '重新打印')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    const reprint = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '确认打印',
    )
    findControl<HTMLElement>(dialog, '.t-select input').click()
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
    expect(drawer.textContent).toContain('系统未找到')
    expect(reprint?.disabled).toBe(false)
    reprint?.click()
    await vi.waitFor(() =>
      expect(desktop.reprintJob).toHaveBeenCalledWith('reprint', target.id, {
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
    await workspace.dispatchMenuAction('history')
    workspace.requestedJobId.value = target.id
    const drawer = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.job-details-drawer'),
    )
    clickButton(drawer, '重新打印')
    const dialog = await vi.waitFor(() =>
      findControl<HTMLElement>(document.body, '.client-dialog-card'),
    )
    vi.mocked(desktop.listPrinters).mockRejectedValueOnce(
      new Error('enumeration failed'),
    )
    await workspace.run(() => workspace.refreshPrinters(true))
    await nextTick()
    expect(dialog.textContent).toContain('打印机列表尚未确认')
    const reprint = Array.from(dialog.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '确认打印',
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
    expect(desktop.reprintJob).not.toHaveBeenCalled()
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
          status: 'submitted' as const,
        }
      }),
    )
    await workspace.dispatchMenuAction('history')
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

  it('splits the task views by phase and selects a system printer', async () => {
    const { container, workspace } = await createFixture()
    await vi.waitFor(() => expect(workspace.jobsStatus.value).toBe('ready'))
    await workspace.dispatchMenuAction('queue')
    await nextTick()
    // 进行中任务只显示等待和执行阶段的任务。
    expect(container.querySelectorAll('tr[data-job-id]')).toHaveLength(1)
    expect(
      container.querySelector('[data-search-value="queued-job"]'),
    ).not.toBeNull()
    expect(container.textContent).not.toContain('failed-job')

    await workspace.dispatchMenuAction('job-issues')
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
    expect(printerButton?.textContent).toContain('默认')
    expect(container.textContent).not.toContain('系统默认')
    expect(container.textContent).toContain('已设为默认')
    expect(container.textContent).toContain('驱动未提供')
    expect(printButton?.disabled).toBe(false)
    printerButton?.click()
    await nextTick()
    expect(workspace.selectedPrinter.value).toBe('office')
    expect(printButton?.disabled).toBe(false)
  })
})
