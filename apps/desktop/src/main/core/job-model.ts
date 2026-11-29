import type {
  DesktopJob,
  DesktopJobAttempt,
  DesktopJobEvent,
  DesktopJobStatistics,
  DesktopJobStatisticsQuery,
  JobAttemptStatus,
  JobEventType,
  PrintJob,
  PrintRequest,
} from '@/shared/contracts'

/** 持久化任务的状态集合。 */
export type JobStatus = PrintJob['status']

/** 终态任务状态。 */
export const terminalJobStatuses: readonly JobStatus[] = [
  'canceled',
  'failed',
  'submitted',
  'unknown',
]

/** 终态任务保留策略。 */
export interface JobRetention {
  maxTerminalJobs: number
  terminalTtlMs: number
}

export const DEFAULT_JOB_RETENTION: Readonly<JobRetention> = Object.freeze({
  maxTerminalJobs: 10_000,
  terminalTtlMs: 90 * 24 * 60 * 60 * 1000,
})

/** 打印内容过期后仍保留的任务参数。 */
export type JobMetadata = Pick<
  DesktopJob,
  | 'copies'
  | 'format'
  | 'name'
  | 'options'
  | 'pages'
  | 'paused'
  | 'previousJobId'
  | 'startedAt'
>

/** 用于去重的记录。 */
export interface JobReceipt {
  idempotencyKey: string
  job: PrintJob
  owner: string
  requestDigest: string
}

/**
 * 队列持有的任务记录；不含打印内容，执行或重印时通过
 * {@link JobStore.loadRequest} 从快照恢复请求。
 */
export interface JobRecord extends JobReceipt {
  /** 当前执行尝试；任务回到排队或进入终态后清空。 */
  attemptId?: string
  cancelRequested?: true
  /** 模板与业务数据快照仍可用。 */
  hasContent: boolean
  metadata: JobMetadata
  /** 持久化的队列排序值，仅未结束的任务持有；展示位置由队列计算。 */
  queuePosition?: number
}

/** 随任务变化写入的事件；所属任务和尝试由存储补全。 */
export interface JobEventInput {
  actor: string
  detail?: Record<string, unknown>
  eventType: JobEventType
}

/** 随任务变化写入的尝试变化；时间取任务的 `updatedAt`。 */
export type AttemptChange =
  | { copies: number; id: string; kind: 'start'; printerName: string }
  | {
      error?: string
      id: string
      kind: 'stage'
      pages?: number
      status: JobAttemptStatus
      warnings: string[]
    }

/** 一次任务状态写入；任务、尝试和事件在同一事务内提交。 */
export interface JobTransition {
  attempt?: AttemptChange
  event?: JobEventInput
}

/**
 * 结构化打印任务存储边界。队列只依赖该契约，不直接绑定 SQLite。
 *
 * 写入方法均为原子操作；失败时不留下部分记录或孤立产物。
 */
export interface JobStore {
  /** 释放数据库连接。 */
  close(): void
  /** 保存任务、打印内容快照及首个事件。 */
  create(record: JobRecord, request: PrintRequest, event: JobEventInput): void
  /** 查询已删除任务的去重收据。 */
  findRemoved(owner: string, idempotencyKey: string): JobReceipt | undefined
  /** 按创建时间聚合统计未删除的任务。 */
  getStatistics(query?: DesktopJobStatisticsQuery): DesktopJobStatistics
  /** 返回最新一次执行尝试仍保存渲染产物的任务标识集合。 */
  latestArtifacts(jobIds: readonly string[]): Set<string>
  /** 按尝试序号返回任务的执行尝试。 */
  listAttempts(jobId: string): DesktopJobAttempt[]
  /** 按发生顺序返回任务事件。 */
  listEvents(jobId: string): DesktopJobEvent[]
  /** 返回未删除的任务，按创建时间升序。 */
  load(): JobRecord[]
  /** 读取任务某次执行尝试保存的渲染产物；不存在时返回 null。 */
  loadArtifact(jobId: string, attemptId: string): Buffer | null
  /**
   * 从快照恢复打印请求；份数、打印机和打印参数取自任务记录。
   * 内容已过期或快照不再符合请求契约时返回 null。
   */
  loadRequest(jobId: string): null | PrintRequest
  /** 解除任务与打印内容快照和渲染产物的关联，并清理不再被引用的内容。 */
  pruneContent(jobId: string): void
  /** 软删除任务并清理其内容，仅保留去重收据。 */
  remove(jobId: string): void
  /** 按传入顺序重写未删除任务的队列位置；只接受未结束的任务。 */
  reorder(orderedIds: readonly string[]): void
  /** 将渲染产物保存为尝试的附件。 */
  saveArtifact(
    attemptId: string,
    content: Buffer,
    format?: 'html' | 'pdf',
  ): void
  /** 写入任务的最新状态及伴随的尝试和事件变化。 */
  update(record: JobRecord, transition?: JobTransition): void
}

/** 判断任务是否已进入终态。 */
export function isTerminalJobStatus(status: JobStatus): boolean {
  return terminalJobStatuses.includes(status)
}

/** 校验并合并保留策略。 */
export function resolveJobRetention(
  value: Partial<JobRetention> = {},
): JobRetention {
  const result = { ...DEFAULT_JOB_RETENTION, ...value }
  if (
    !Number.isInteger(result.maxTerminalJobs) ||
    result.maxTerminalJobs < 1 ||
    !Number.isInteger(result.terminalTtlMs) ||
    result.terminalTtlMs < 1
  ) {
    throw new RangeError('Retention values must be positive integers')
  }
  return result
}
