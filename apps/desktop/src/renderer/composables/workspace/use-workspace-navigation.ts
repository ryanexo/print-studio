import type { RouteLocationRaw } from 'vue-router'

import { computed } from 'vue'
import { useRouter } from 'vue-router'

import type { WorkspaceRoute } from '@/renderer/router'
import type { DiagnosticFilters } from '@/renderer/utils/diagnostic-view'
import type { DesktopJob, MenuAction } from '@/shared/contracts'

import { jobCategory } from '@/renderer/services/job-console'

/** 统一导航和命令触发后的刷新，领域操作由调用方提供。 */
export function useWorkspaceNavigation(options: {
  createPairing: () => Promise<unknown>
  reconnectService: () => Promise<void>
  refresh: () => Promise<void>
  refreshLogs: () => Promise<void>
  refreshPrinters: () => Promise<unknown>
  requestedJobId: { value: string }
  submitTestPage: () => Promise<void>
}) {
  const router = useRouter()
  const section = computed(
    () => router.currentRoute.value.name as WorkspaceRoute,
  )

  /** 页面切换完成后执行对应的读取操作。 */
  async function navigate(
    to: RouteLocationRaw,
    refresh?: () => Promise<unknown>,
  ): Promise<void> {
    await router.push(to)
    await refresh?.()
  }

  async function createPairing(): Promise<void> {
    await options.createPairing()
    await navigate({ name: 'connection' }, options.refresh)
  }

  async function showPrinters(): Promise<void> {
    await navigate({ name: 'printers' }, options.refreshPrinters)
  }

  async function printTestPage(): Promise<void> {
    await options.submitTestPage()
    await navigate({ name: 'queue' }, options.refresh)
  }

  /** 打开运行日志并使用本次指定的筛选条件。 */
  async function viewLogs(filters: DiagnosticFilters = {}): Promise<void> {
    await navigate({ name: 'logs', query: { ...filters } }, options.refreshLogs)
  }

  async function viewPrinterJobs(printer: string): Promise<void> {
    await navigate({ name: 'history', query: { printer } }, options.refresh)
  }

  /** 打开任务所在的任务页面并定位到详情；进行中任务与历史任务分属两个页面。 */
  async function openJob(job: DesktopJob): Promise<void> {
    const active = jobCategory(job) === 'active'
    await navigate({ name: active ? 'queue' : 'history' }, options.refresh)
    options.requestedJobId.value = job.id
  }

  const actions = {
    configuration: () => navigate({ name: 'configuration' }),
    connection: () => navigate({ name: 'connection' }, options.refresh),
    'connection-settings': () =>
      navigate({ name: 'configuration', query: { tab: 'connection' } }),
    history: () => navigate({ name: 'history' }, options.refresh),
    'job-issues': () =>
      navigate({ name: 'history', query: { tab: 'issues' } }, options.refresh),
    jobs: () => navigate({ name: 'queue' }, options.refresh),
    logs: () => viewLogs(),
    overview: () => navigate({ name: 'overview' }, options.refresh),
    pairing: createPairing,
    'print-settings': () =>
      navigate({ name: 'configuration', query: { tab: 'general' } }),
    printers: showPrinters,
    queue: () => navigate({ name: 'queue' }, options.refresh),
    reconnect: async () => {
      await options.reconnectService()
      await navigate({ name: 'connection' })
    },
    'test-page': async () => {
      await showPrinters()
      await printTestPage()
    },
  } satisfies Record<
    'connection-settings' | 'job-issues' | 'overview' | MenuAction,
    () => Promise<void>
  >

  /** 执行菜单与命令面板共用的工作区操作。 */
  function dispatchMenuAction(action: keyof typeof actions): Promise<void> {
    return actions[action]()
  }

  return {
    createPairing,
    dispatchMenuAction,
    openJob,
    printTestPage,
    section,
    showPrinters,
    viewLogs,
    viewPrinterJobs,
  }
}
