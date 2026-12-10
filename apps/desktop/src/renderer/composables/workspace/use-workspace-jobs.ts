import { v7 as uuidv7 } from 'uuid'
import { onBeforeUnmount, ref, shallowRef } from 'vue'

import type {
  DesktopApi,
  DesktopJob,
  DesktopJobDetail,
  DesktopJobStatistics,
  JobAction,
  JobEditInput,
  JobOverrides,
  JobReorderTarget,
  JobResubmitAction,
} from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'
import type { useWorkspacePrinters } from './use-workspace-printers'

import { trans } from '../../locales/runtime'
import { canActOnJob, isResubmitAction } from '../../services/job-console'

/** 管理任务快照与批量操作。 */
export function useWorkspaceJobs(
  desktop: Pick<
    DesktopApi,
    | 'actOnJob'
    | 'editJob'
    | 'getJobArtifact'
    | 'getJobDetail'
    | 'getJobStatistics'
    | 'listJobs'
    | 'onJobsChanged'
    | 'reorderJob'
    | 'reprintJob'
  >,
  options: {
    dialog: Pick<InteractionDialogApi, 'confirm' | 'dismiss' | 'open'>
    feedback: Pick<WorkspaceFeedback, 'reportError'>
    message: Pick<WorkspaceMessages, 'success' | 'warning'>
    printers: Pick<
      ReturnType<typeof useWorkspacePrinters>,
      'hasPrinter' | 'printersStatus' | 'refreshPrinters'
    >
  },
) {
  const { dialog, feedback, message, printers } = options
  const jobs = shallowRef<DesktopJob[]>([])
  const jobsBusy = ref(false)
  const jobsUpdatedAt = ref<number>()
  const requestedJobId = ref('')
  const jobsStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  const jobDetail = ref<DesktopJobDetail | null>(null)
  const jobDetailStatus = ref<'idle' | 'loading' | 'ready' | 'unavailable'>(
    'idle',
  )
  const jobStatistics = ref<DesktopJobStatistics>()
  let jobsRefresh: Promise<boolean> | undefined
  let jobsChanged = false
  let detailVersion = 0
  let detailId = ''
  let disposed = false
  let reprintDialogId: string | undefined

  /** 读取最新任务快照；进行中的读取结束后合并补读，避免 IPC 堆积。 */
  function refreshJobs(): Promise<boolean> {
    if (disposed) {
      return Promise.resolve(false)
    }
    jobsChanged = true
    jobsRefresh ??= drainJobsRefresh().finally(() => {
      jobsRefresh = undefined
      if (jobsChanged && !disposed) {
        void refreshJobs()
      }
    })
    return jobsRefresh
  }

  /** 合并读取期间发生的变化，不因持续提交而丢弃已读取的快照。 */
  async function drainJobsRefresh(): Promise<boolean> {
    let ready = false
    while (jobsChanged && !disposed) {
      jobsChanged = false
      ready = await readJobs()
    }
    return ready && !disposed
  }

  /** 读取任务、统计及当前打开的详情。 */
  async function readJobs(): Promise<boolean> {
    const detail = detailId ? refreshJobDetail(detailId) : undefined
    const statistics = desktop.getJobStatistics().catch((cause: unknown) => {
      console.error(cause)
      return undefined
    })
    try {
      const result = await desktop.listJobs()
      if (disposed) {
        return false
      }
      jobs.value = result
      jobsUpdatedAt.value = Date.now()
      jobsStatus.value = 'ready'
    } catch (cause) {
      console.error(cause)
      if (!disposed) {
        jobsStatus.value = 'unavailable'
      }
    }
    const [summary] = await Promise.all([statistics, detail])
    if (disposed) {
      return false
    }
    jobStatistics.value = summary
    return jobsStatus.value === 'ready'
  }

  /** 读取任务详情及其尝试和事件；只采用最近一次请求的结果。 */
  async function refreshJobDetail(id: string): Promise<boolean> {
    if (disposed) {
      return false
    }
    const version = ++detailVersion
    if (detailId !== id) {
      detailId = id
      jobDetail.value = null
      jobDetailStatus.value = 'loading'
    }
    try {
      const result = await desktop.getJobDetail(id)
      if (disposed || version !== detailVersion) {
        return false
      }
      jobDetail.value = result
      jobDetailStatus.value = result ? 'ready' : 'unavailable'
      return Boolean(result)
    } catch (cause) {
      if (!disposed && version === detailVersion) {
        jobDetailStatus.value = 'unavailable'
      }
      console.error(cause)
      return false
    }
  }

  /** 清除已关闭任务的详情，避免抽屉再次打开时显示旧记录。 */
  function clearJobDetail(): void {
    detailVersion++
    detailId = ''
    jobDetail.value = null
    jobDetailStatus.value = 'idle'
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
      ...(action === 'remove' && { confirmTheme: 'danger' }),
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
      if (disposed) {
        break
      }
      if (
        isResubmitAction(action) &&
        !printers.hasPrinter(overrides?.printerName ?? job.printerName)
      ) {
        missingPrinters++
        continue
      }
      try {
        const done = isResubmitAction(action)
          ? (await desktop.reprintJob(action, job.id, overrides)) !== null
          : await desktop.actOnJob(action, job.id)
        if (done) {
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
    overrides?: 'configure' | JobOverrides,
  ): Promise<void> {
    if (
      disposed ||
      jobsBusy.value ||
      !targets.length ||
      !targets.every((job) => canActOnJob(job, action))
    ) {
      return
    }
    jobsBusy.value = true
    try {
      let settings: JobOverrides | undefined
      if (overrides === 'configure') {
        const job = targets[0]
        if (targets.length !== 1 || !isResubmitAction(action)) {
          return
        }
        settings = await configureReprint(action, job)
        if (!settings) {
          return
        }
      } else {
        if (!(await confirmAction(action, targets))) {
          return
        }
        settings = overrides
      }
      if (disposed) {
        return
      }
      if (isResubmitAction(action) && !(await verifyPrinters())) {
        return
      }
      if (disposed) {
        return
      }
      const { completed, missingPrinters } = await executeBatch(
        action,
        targets,
        settings,
      )
      if (!disposed) {
        await refreshJobs()
        await reportBatch(targets.length, completed, missingPrinters)
      }
    } finally {
      jobsBusy.value = false
    }
  }

  /** 用同一弹层收集参数并确认重新打印。 */
  async function configureReprint(
    action: JobResubmitAction,
    job: DesktopJob,
  ): Promise<JobOverrides | undefined> {
    const id = uuidv7()
    reprintDialogId = id
    try {
      const result = await dialog.open({
        id,
        kind: 'job-reprint',
        request: { action, job },
      })
      if (result && typeof result === 'object' && 'printerName' in result) {
        return result
      }
      return undefined
    } finally {
      reprintDialogId = undefined
    }
  }

  /**
   * 编辑等待中任务的打印参数；先校验打印机列表，失败时保留调用方的输入。
   *
   * @returns 任务状态不允许或保存失败时返回 `false`。
   */
  async function editJob(
    job: DesktopJob,
    update: JobEditInput,
  ): Promise<boolean> {
    if (jobsBusy.value) {
      return false
    }
    jobsBusy.value = true
    try {
      if (!(await verifyPrinters())) {
        return false
      }
      try {
        const done = await desktop.editJob(job.id, {
          ...update,
          expectedSequence: job.sequence,
        })
        if (!done) {
          void refreshJobs()
          await message.warning(trans('client.jobs.editUnavailable'))
          return false
        }
      } catch (cause) {
        feedback.reportError(cause)
        await message.warning(trans('client.jobs.editFailed'))
        return false
      }
      await refreshJobs()
      await message.success(trans('client.jobs.editSuccess'))
      return true
    } finally {
      jobsBusy.value = false
    }
  }

  /** 调整等待中任务在队列中的位置；结果由列表顺序变化直接体现。 */
  async function reorderJob(
    id: string,
    target: JobReorderTarget,
  ): Promise<void> {
    if (jobsBusy.value) {
      return
    }
    jobsBusy.value = true
    try {
      try {
        if (!(await desktop.reorderJob(id, target))) {
          await message.warning(trans('client.jobs.reorderUnavailable'))
        }
      } catch (cause) {
        feedback.reportError(cause)
        await message.warning(trans('client.jobs.reorderFailed'))
        return
      }
      await refreshJobs()
    } finally {
      jobsBusy.value = false
    }
  }

  /** 读取任务执行尝试的渲染产物；失败时返回 null 并记录原因。 */
  async function loadJobArtifact(
    id: string,
    attemptId: string,
  ): Promise<null | string> {
    try {
      return await desktop.getJobArtifact(id, attemptId)
    } catch (cause) {
      console.error(cause)
      return null
    }
  }

  /** 读取任务最新一次保存产物的执行尝试，供列表预览；失败时返回 null。 */
  async function loadJobPreview(id: string): Promise<null | string> {
    try {
      const detail = await desktop.getJobDetail(id)
      const attempt = detail?.attempts
        .filter((entry) => entry.hasArtifact)
        .at(-1)
      if (!attempt) {
        return null
      }
      return await desktop.getJobArtifact(id, attempt.id)
    } catch (cause) {
      console.error(cause)
      return null
    }
  }

  const offJobsChanged = desktop.onJobsChanged(() => void refreshJobs())
  onBeforeUnmount(() => {
    disposed = true
    if (reprintDialogId) {
      dialog.dismiss(reprintDialogId)
    }
    offJobsChanged()
  })

  return {
    actOnJobs,
    clearJobDetail,
    editJob,
    jobDetail,
    jobDetailStatus,
    jobs,
    jobsBusy,
    jobsStatus,
    jobStatistics,
    jobsUpdatedAt,
    loadJobArtifact,
    loadJobPreview,
    refreshJobDetail,
    refreshJobs,
    reorderJob,
    requestedJobId,
  }
}
