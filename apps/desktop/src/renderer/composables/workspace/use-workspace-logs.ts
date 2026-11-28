import { onBeforeUnmount, ref } from 'vue'

import type { DesktopApi } from '@/shared/contracts'

/** 管理诊断日志快照及依赖日志目录的宿主操作。 */
export function useWorkspaceLogs(
  desktop: Pick<
    DesktopApi,
    'clearLogs' | 'listLogs' | 'openLogDirectory' | 'selectLogDirectory'
  >,
  waitForGeneralSettings: () => Promise<void>,
) {
  const logs = ref<string[]>([])
  const logsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  let logsVersion = 0
  let disposed = false

  /** 清理诊断日志后刷新工作区列表及搜索数据。 */
  async function clearLogs(): Promise<void> {
    await waitForGeneralSettings()
    await desktop.clearLogs()
    await refreshLogs()
  }

  async function refreshLogs(): Promise<void> {
    const version = ++logsVersion
    logsStatus.value = 'loading'
    try {
      const entries = await desktop.listLogs()
      if (!disposed && version === logsVersion) {
        logs.value = entries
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

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    clearLogs,
    logs,
    logsStatus,
    openLogDirectory,
    refreshLogs,
    selectLogDirectory: desktop.selectLogDirectory,
  }
}
