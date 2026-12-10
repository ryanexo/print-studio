import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import type { DesktopApi } from '../../../shared/contracts'
import type { WorkspaceFeedback } from './interaction'

import { readDiagnosticFilters } from '../../utils/diagnostic-view'

/** 管理诊断日志快照及依赖日志目录的宿主操作。 */
export function useWorkspaceLogs(
  desktop: Pick<
    DesktopApi,
    'clearLogs' | 'listLogs' | 'openLogDirectory' | 'selectLogDirectory'
  >,
  waitForGeneralSettings: () => Promise<void>,
  feedback: Pick<WorkspaceFeedback, 'run'>,
) {
  const route = useRoute()
  const requestedDate = computed(() => {
    if (route.name === 'logs') {
      return readDiagnosticFilters(route.query).date ?? null
    }
  })
  const logDate = ref<null | string>(null)
  const logDates = ref<string[]>([])
  const logs = ref<string[]>([])
  const logUsage = ref({ dayBytes: 0, totalBytes: 0, truncated: false })
  const logsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  let pending: undefined | { date?: string; result: Promise<void> }
  let logsVersion = 0
  let disposed = false

  /** 清理诊断日志后刷新工作区列表及搜索数据。 */
  async function clearLogs(): Promise<void> {
    await waitForGeneralSettings()
    await desktop.clearLogs()
    await refreshLogs(true)
  }

  /** 合并路由监听和导航命令同时发起的同日读取。 */
  function refreshLogs(force = false): Promise<void> {
    const date = requestedDate.value ?? undefined
    if (!force && pending && pending.date === date) {
      return pending.result
    }
    const result = readLogs(date).finally(() => {
      if (pending?.result === result) {
        pending = undefined
      }
    })
    pending = { date, result }
    return result
  }

  /** 读取指定日期并仅应用最新请求的结果。 */
  async function readLogs(date: string | undefined): Promise<void> {
    const version = ++logsVersion
    logsStatus.value = 'loading'
    try {
      const snapshot = await desktop.listLogs(date)
      if (!disposed && version === logsVersion) {
        logDate.value = snapshot.date
        logDates.value = snapshot.dates
        logs.value = snapshot.entries
        logUsage.value = {
          dayBytes: snapshot.dayBytes,
          totalBytes: snapshot.totalBytes,
          truncated: snapshot.truncated,
        }
        logsStatus.value = 'ready'
      }
    } catch (cause) {
      if (!disposed && version === logsVersion) {
        logsStatus.value = 'unavailable'
        throw cause
      }
    }
  }

  /** 等待目录设置生效后打开目录。 */
  async function openLogDirectory(): Promise<void> {
    await waitForGeneralSettings()
    await desktop.openLogDirectory()
  }

  watch(
    requestedDate,
    (date) => {
      if (date !== undefined) {
        void feedback.run(refreshLogs)
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    clearLogs,
    logDate,
    logDates,
    logs,
    logsStatus,
    logUsage,
    openLogDirectory,
    refreshLogs,
    selectLogDirectory: desktop.selectLogDirectory,
  }
}
