import type {
  DesktopJob,
  JobAction,
  JobEventType,
  JobResubmitAction,
  PrinterInfo,
} from '../../shared/contracts'

/** 任务列表的分类，包括整个队列。 */
export const jobTabs = ['all', 'active', 'done', 'issues'] as const
/** 任务列表分类。 */
export type JobTab = (typeof jobTabs)[number]

/** 对应主进程队列支持的桌面操作，按界面展示顺序排列。 */
export const jobActions: readonly JobAction[] = [
  'pause',
  'resume',
  'retry',
  'reprint',
  'cancel',
  'remove',
]

/** 任务标签与执行记录共用的状态。 */
export type JobState = JobEventType

/** 列表概览、状态标签及筛选使用的互斥任务状态。 */
export const jobOverviewStates = [
  'running',
  'waiting',
  'submitted',
  'failed',
  'unknown',
  'canceled',
] as const
/** 任务列表中的状态。 */
export type JobOverviewState = (typeof jobOverviewStates)[number]

/** 将执行阶段与取消请求映射为列表中的可识别状态。 */
export function jobOverviewState(job: DesktopJob): JobOverviewState {
  if (isRunning(job)) {
    return 'running'
  }
  if (job.status === 'queued') {
    return 'waiting'
  }
  if (job.status === 'submitted') {
    return 'submitted'
  }
  if (job.status === 'canceled') {
    return 'canceled'
  }
  if (job.status === 'unknown') {
    return 'unknown'
  }
  return 'failed'
}

/** 判断任务是否正在由客户端处理，而非等待或已交给系统。 */
export function isRunning(job: DesktopJob): boolean {
  return (
    job.status === 'rendering' ||
    job.status === 'previewing' ||
    job.status === 'submitting'
  )
}

/** 依据队列阶段对任务分组。 */
export function jobCategory(job: DesktopJob): Exclude<JobTab, 'all'> {
  if (job.status === 'failed' || job.status === 'unknown') {
    return 'issues'
  }
  if (job.status === 'submitted' || job.status === 'canceled') {
    return 'done'
  }
  return 'active'
}

/** 阶段相同的任务可另有暂停或取消请求。 */
export function jobState(job: DesktopJob): JobState {
  if (job.cancelPending) {
    return 'cancelPending'
  }
  if (job.paused && job.status === 'queued') {
    return 'paused'
  }
  return job.status
}

/** 为每一种任务状态提供与队列约束一致的操作。 */
export function canActOnJob(job: DesktopJob, action: JobAction): boolean {
  switch (action) {
    case 'cancel':
      return (
        !job.cancelPending &&
        (job.status === 'queued' ||
          job.status === 'rendering' ||
          job.status === 'previewing')
      )
    case 'pause':
      return jobState(job) === 'queued'
    case 'remove':
      return jobCategory(job) !== 'active'
    case 'reprint':
      return jobCategory(job) === 'done' && Boolean(job.canReprint)
    case 'resume':
      return jobState(job) === 'paused'
    case 'retry':
      return jobCategory(job) === 'issues' && Boolean(job.canReprint)
  }
}

/** 只有等待中的任务（含已暂停）可以编辑打印参数。 */
export function canEditJob(job: DesktopJob): boolean {
  return job.status === 'queued'
}

/** 只有等待中的任务（含已暂停）可以调整队列顺序。 */
export function canReorderJob(job: DesktopJob): boolean {
  return job.status === 'queued'
}

/** 渲染产物可用于预览；排队中尚未渲染的任务没有产物。 */
export function canPreviewJob(job: DesktopJob): boolean {
  return job.hasArtifact === true
}

/** 判断操作是否会以原任务参数创建新任务。 */
export function isResubmitAction(
  action: JobAction,
): action is JobResubmitAction {
  return action === 'retry' || action === 'reprint'
}

/** 只有成功枚举后才能确认目标队列仍存在；不代表设备在线。 */
export function isListedPrinter(
  name: string,
  printers: readonly PrinterInfo[],
  verified: boolean,
): boolean {
  return (
    verified &&
    Boolean(name) &&
    printers.some((printer) => printer.name === name)
  )
}

/** 仅依据设备上报的队列状态推断异常；已枚举不等于设备在线。 */
export function printerState(
  printer: PrinterInfo | undefined,
  verified: boolean,
) {
  if (!verified) {
    return 'unverified'
  }
  if (!printer) {
    return 'missing'
  }
  const options = printer.options
  const reasons = new Set(
    options?.['printer-state-reasons']
      ?.toLowerCase()
      .split(/[\s,]+/)
      .map((reason) => reason.replace(/-(report|warning|error)$/, '')),
  )
  if (reasons.has('offline')) {
    return 'offline'
  }
  if (reasons.has('media-empty') || reasons.has('media-needed')) {
    return 'paper'
  }
  if (
    options?.['printer-state'] === '5' ||
    options?.['printer-is-accepting-jobs'] === 'false' ||
    reasons.has('media-jam') ||
    reasons.has('paused')
  ) {
    return 'attention'
  }
  return 'available'
}

/** 从首次渲染开始计时，不把任务排队时间当成执行时间。 */
export function executionSeconds(
  job: DesktopJob,
  now: number,
): number | undefined {
  const started = job.startedAt
  if (started === undefined) {
    return undefined
  }
  const end = isRunning(job) ? now : job.updatedAt
  return Math.max(0, Math.floor((end - started) / 1000))
}

/** 将任务生命周期映射到 TDesign 标签的语义主题。 */
export function jobStatusTheme(
  job: DesktopJob,
): 'danger' | 'default' | 'primary' | 'success' | 'warning' {
  switch (jobState(job)) {
    case 'cancelPending':
    case 'paused':
    case 'unknown':
      return 'warning'
    case 'failed':
      return 'danger'
    case 'previewing':
    case 'rendering':
    case 'submitting':
      return 'primary'
    case 'submitted':
      return 'success'
    default:
      return 'default'
  }
}
