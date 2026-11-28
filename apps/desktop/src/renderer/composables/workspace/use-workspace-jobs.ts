import { onBeforeUnmount, ref } from 'vue'

import type {
  DesktopApi,
  DesktopJob,
  JobAction,
  JobOverrides,
} from '@/shared/contracts'
import type { InteractionDialogApi } from '@/shared/interaction'

import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'
import type { useWorkspacePrinters } from './use-workspace-printers'

import { trans } from '../../locales/runtime'
import { isResubmitAction } from '../../services/job-console'

/** 管理任务快照与批量操作。 */
export function useWorkspaceJobs(
  desktop: Pick<DesktopApi, 'actOnJob' | 'listJobs' | 'onJobsChanged'>,
  options: {
    dialog: Pick<InteractionDialogApi, 'confirm'>
    feedback: Pick<WorkspaceFeedback, 'reportError'>
    message: Pick<WorkspaceMessages, 'success' | 'warning'>
    printers: Pick<
      ReturnType<typeof useWorkspacePrinters>,
      'hasPrinter' | 'printersStatus' | 'refreshPrinters'
    >
  },
) {
  const { dialog, feedback, message, printers } = options
  const jobs = ref<DesktopJob[]>([])
  const jobsBusy = ref(false)
  const jobsUpdatedAt = ref<number>()
  const requestedJobId = ref('')
  const jobsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  let jobsVersion = 0
  let disposed = false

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

  /** 危险操作统一确认，重试未知状态时使用专用提示。 */
  async function confirmAction(
    action: JobAction,
    targets: readonly DesktopJob[],
  ): Promise<boolean> {
    if (!['cancel', 'remove', 'reprint', 'retry'].includes(action)) {
      return true
    }
    const unknown = targets.some((job) => job.status === 'unknown')
    let messageKey = `client.jobs.confirm.${action}`
    if (unknown && action === 'remove') {
      messageKey = 'client.jobs.unknownRemoveMessage'
    } else if (unknown && action === 'retry') {
      messageKey = 'client.jobs.confirmUnknown'
    }
    return dialog.confirm({
      confirmLabel: trans(`client.jobs.actions.${action}`),
      message: trans(messageKey, { count: String(targets.length) }),
      title: trans('client.jobs.confirmTitle', {
        action: trans(`client.jobs.actions.${action}`),
      }),
    })
  }

  /** 重印前重新枚举打印机；查询失败时中止整批提交。 */
  async function verifyPrinters(): Promise<boolean> {
    try {
      const result = await printers.refreshPrinters(true)
      if (result && printers.printersStatus.value === 'ready') {
        return true
      }
    } catch (cause) {
      feedback.reportError(cause)
    }
    await message.warning(trans('client.jobs.printersUnavailable'))
    return false
  }

  /** 按顺序执行任务操作，单个失败时继续处理其余任务。 */
  async function executeBatch(
    action: JobAction,
    targets: readonly DesktopJob[],
    overrides?: JobOverrides,
  ) {
    let completed = 0
    let missingPrinters = 0
    for (const job of targets) {
      if (
        isResubmitAction(action) &&
        !printers.hasPrinter(overrides?.printerName ?? job.printerName)
      ) {
        missingPrinters++
        continue
      }
      try {
        if (await desktop.actOnJob(action, job.id, overrides)) {
          completed++
        }
      } catch (cause) {
        // 主进程已记录 IPC 错误；批量操作继续处理其余任务。
        console.error(cause)
      }
    }
    return { completed, missingPrinters }
  }

  /** 告知用户批次结果，单独标明目标打印机缺失。 */
  async function reportBatch(
    total: number,
    completed: number,
    missingPrinters: number,
  ): Promise<void> {
    const values = {
      completed: String(completed),
      failed: String(total - completed),
    }
    if (completed === total) {
      await message.success(trans('client.jobs.actionSuccess', values))
    } else if (missingPrinters) {
      await message.warning(
        trans('client.jobs.actionMissingPrinters', {
          ...values,
          missing: String(missingPrinters),
        }),
      )
    } else {
      await message.warning(trans('client.jobs.actionPartial', values))
    }
  }

  /** 确认并执行批量操作，完成后刷新任务快照。 */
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
      if (!(await confirmAction(action, targets))) {
        return
      }
      if (isResubmitAction(action) && !(await verifyPrinters())) {
        return
      }
      const { completed, missingPrinters } = await executeBatch(
        action,
        targets,
        overrides,
      )
      await refreshJobs()
      await reportBatch(targets.length, completed, missingPrinters)
    } finally {
      jobsBusy.value = false
    }
  }

  const offJobsChanged = desktop.onJobsChanged(() => void refreshJobs())
  onBeforeUnmount(() => {
    disposed = true
    offJobsChanged()
  })

  return {
    actOnJobs,
    jobs,
    jobsBusy,
    jobsStatus,
    jobsUpdatedAt,
    refreshJobs,
    requestedJobId,
  }
}
