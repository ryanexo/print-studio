import type { PrintLimits, Submission } from '@printstack/bridge'

import {
  isTerminalStatus,
  parsePrintRequest,
  resolvePrintLimits,
} from '@printstack/bridge'
import { ProtocolError } from '@printstack/protocol'
import stringify from 'fast-json-stable-stringify'
import { createHash } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'

import type {
  DesktopJob,
  DesktopJobDetail,
  DesktopJobStatistics,
  DesktopJobStatisticsQuery,
  JobEditInput,
  JobEventType,
  JobOverrides,
  JobReorderTarget,
  JobResubmitAction,
  JobStateAction,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '../../shared/contracts'
import type {
  AttemptChange,
  JobMetadata,
  JobReceipt,
  JobRecord,
  JobRetention,
  JobStore,
} from './job-model'

import { resolveJobRetention } from './job-model'

export type { JobReceipt, JobRecord, JobRetention, JobStore } from './job-model'
export { DEFAULT_JOB_RETENTION } from './job-model'

/** 渲染结果及供预览、提交共用的产物。 */
export interface PreparedPrint {
  content: string
  format?: 'html' | 'pdf'
  pages?: number
  sheet?: { height: number; width: number }
  warnings: string[]
}

/** 渲染、预览与设备提交由宿主注入，队列负责状态及恢复。 */
export interface PrintExecutor<Prepared extends PreparedPrint = PreparedPrint> {
  listPrinters(): Promise<PrinterInfo[]>
  prepare(request: PrintRequest): Promise<Prepared>
  preview(
    prepared: Prepared,
    request: PrintRequest,
    signal: AbortSignal,
  ): Promise<void | { prepared: Prepared; request: PrintRequest }>
  submit(prepared: Prepared, request: PrintRequest): Promise<void>
  /** 返回可归档的渲染产物；未实现时不保存产物。 */
  toArtifact?(prepared: Prepared): Buffer | undefined
}

/** 在设备调用前确定失败时使用，表示没有产生打印副作用。 */
export class PrintPreparationError extends Error {}

/** 实际分页后所选范围越界，或奇偶页筛选结果为空。 */
export class PrintPageSelectionError extends PrintPreparationError {}

/** 打印版面页数超限，保留原始页数与当前上限供预览和队列反馈。 */
export class PrintPageLimitError extends PrintPreparationError {
  constructor(
    readonly pages: number,
    readonly maxPages: number,
  ) {
    super(`Document has ${pages} pages; the limit is ${maxPages}`)
  }
}

/** 用户在预览中取消，或系统报告打印任务已取消。 */
export class PrintCanceledError extends Error {}

/** 入队被拒绝，任务未产生打印副作用。 */
export class PrintQueueError extends Error {
  constructor(
    readonly reason: 'conflict' | 'full' | 'size',
    message: string,
  ) {
    super(message)
  }
}

/** 队列停止时等待在途任务完成的最长时间。 */
const STOP_GRACE_MS = 10_000
const RETENTION_RETRY_MS = 60_000
const MAX_TIMER_MS = 2_147_483_647
/** 系统发起的状态变化使用的事件主体。 */
const SYSTEM_ACTOR = 'system'

/** 计算规范化请求摘要；字段顺序不同的 JSON 对象共享同一摘要。 */
export function digestRequest(request: PrintRequest | Submission): string {
  return createHash('sha256').update(stringify(request)).digest('hex')
}

/** 提取可在打印内容过期后保留的任务参数。 */
function jobMetadata(request: PrintRequest): JobMetadata {
  const name =
    request.document && 'name' in request.document
      ? request.document.name
      : undefined
  return {
    copies: request.copies,
    format: request.content?.type ?? 'template',
    ...(typeof name === 'string' && name.trim()
      ? { name: name.trim().slice(0, 256) }
      : {}),
    ...(request.options ? { options: request.options } : {}),
    ...(request.document ? { pages: request.document.pages.length } : {}),
  }
}

/** 创建持久任务队列并恢复上次未完成的任务。 */
export function createJobQueue<Prepared extends PreparedPrint>(
  store: JobStore,
  executor: PrintExecutor<Prepared>,
  options: {
    /** 已结束任务的历史保留时长，由运行时提供当前设置。 */
    historyTtlMs?: () => number
    limits?: Partial<PrintLimits>
    onChange?: (owner: string) => void
    onError?: (error: unknown) => void
    /** 系统确认接收任务后通知订阅方。 */
    onSubmitted?: (printerName: string) => void
    /** 读取当前单任务页数上限，固定限制仍可用于独立队列。 */
    readMaxPages?: () => number
    /** 终态任务的内容与记录保留策略。 */
    retention?: Partial<JobRetention>
    /** `block` 遇到渲染警告时停止打印，`allow` 记录警告后继续提交。 */
    warningPolicy?: 'allow' | 'block' | (() => 'allow' | 'block')
  } = {},
) {
  const limits = resolvePrintLimits(options.limits)
  /** 将当前页数偏好合并到队列的固定资源限制。 */
  function currentLimits(): PrintLimits {
    return { ...limits, maxPages: options.readMaxPages?.() ?? limits.maxPages }
  }

  const onError = options.onError ?? console.error
  const retention = resolveJobRetention(options.retention)
  const jobs = store.load()
  let running = false
  let stopped = false
  let abandoned = false
  let active: Promise<void> | undefined
  let stopping: Promise<void> | undefined
  const reviewedPrints = new Map<string, Prepared>()
  let previewAbort: AbortController | undefined
  let retentionTimer: ReturnType<typeof setTimeout> | undefined

  function publishChange(owner: string): void {
    try {
      options.onChange?.(owner)
    } catch (error) {
      onError(error)
    }
  }

  function wake(): void {
    if (running || stopped) {
      return
    }
    active = processQueue().catch(onError)
  }

  /** 持久化新的记录后再更新内存，存储失败时内存状态保持不变。 */
  function commit(
    stored: JobRecord,
    next: JobRecord,
    transition: Parameters<JobStore['update']>[1],
  ): void {
    store.update(next, transition)
    Object.assign(stored, next)
    publishChange(stored.owner)
  }

  /**
   * 写入任务的新状态；阶段变化时同步推进当前执行尝试并记录事件。
   * 进入 `rendering` 开始新的尝试，回到排队或进入终态时结束该尝试。
   */
  function update(
    stored: JobRecord,
    patch: Partial<Pick<PrintJob, 'error' | 'status' | 'warnings'>>,
    change: { actor?: string; cancelRequested?: boolean; pages?: number } = {},
  ): void {
    const job = {
      ...stored.job,
      ...patch,
      sequence: stored.job.sequence + 1,
      updatedAt: Date.now(),
    }
    const terminal = isTerminalStatus(job.status)
    const pending =
      !terminal && (change.cancelRequested ?? Boolean(stored.cancelRequested))
    const statusChanged = job.status !== stored.job.status
    let attemptId = stored.attemptId
    let attempt: AttemptChange | undefined
    if (statusChanged && job.status === 'rendering') {
      attemptId = uuidv7()
      attempt = {
        copies: stored.metadata.copies ?? 1,
        id: attemptId,
        kind: 'start',
        printerName: job.printerName,
      }
    } else if (attemptId && (statusChanged || patch.warnings)) {
      attempt = {
        id: attemptId,
        kind: 'stage',
        pages: change.pages,
        status: job.status === 'queued' ? 'interrupted' : job.status,
        warnings: job.warnings,
        ...(job.error === undefined ? {} : { error: job.error }),
      }
    }
    let eventType: JobEventType | undefined
    if (statusChanged) {
      eventType = job.status
    } else if (pending && !stored.cancelRequested) {
      eventType = 'cancelPending'
    }
    commit(
      stored,
      {
        ...stored,
        attemptId: terminal || job.status === 'queued' ? undefined : attemptId,
        cancelRequested: pending ? true : undefined,
        job,
        metadata: {
          ...stored.metadata,
          pages: change.pages ?? stored.metadata.pages,
          paused: terminal ? undefined : stored.metadata.paused,
          startedAt:
            stored.metadata.startedAt ??
            (attempt?.kind === 'start' ? job.updatedAt : undefined),
        },
        queuePosition: terminal ? undefined : stored.queuePosition,
      },
      {
        attempt,
        event: eventType && {
          actor: change.actor ?? SYSTEM_ACTOR,
          eventType,
          ...(statusChanged && job.error
            ? { detail: { error: job.error } }
            : {}),
        },
      },
    )
  }

  function snapshot(stored: JobReceipt): PrintJob {
    return structuredClone(stored.job)
  }

  /** 终态任务在内容保留期内可基于快照重新提交。 */
  function canReprint(stored: JobRecord, now: number): boolean {
    return (
      isTerminalStatus(stored.job.status) &&
      stored.hasContent &&
      stored.job.updatedAt + retention.terminalTtlMs > now
    )
  }

  function desktopJob(
    stored: JobRecord,
    now: number,
    hasArtifact: boolean,
    queuePosition?: number,
  ): DesktopJob {
    const result: DesktopJob = {
      ...stored.metadata,
      ...stored.job,
      cancelPending: Boolean(stored.cancelRequested),
      canReprint: canReprint(stored, now),
      hasArtifact,
    }
    if (queuePosition !== undefined) {
      result.queuePosition = queuePosition
    }
    return structuredClone(result)
  }

  /** 返回未结束任务的执行顺序，保留相同位置的原始入队顺序。 */
  function orderedQueue(): JobRecord[] {
    return jobs
      .filter((entry) => !isTerminalStatus(entry.job.status))
      .sort((first, second) => {
        const firstPosition = first.queuePosition ?? Number.MAX_SAFE_INTEGER
        const secondPosition = second.queuePosition ?? Number.MAX_SAFE_INTEGER
        return firstPosition - secondPosition
      })
  }

  /** 返回工作区摘要，不传输原始打印内容。 */
  function listDesktop(): DesktopJob[] {
    const now = Date.now()
    const artifacts = store.latestArtifacts(jobs.map((entry) => entry.job.id))
    const positions = new Map<string, number>()
    orderedQueue().forEach((stored, index) => {
      positions.set(stored.job.id, index + 1)
    })
    return jobs
      .map((stored) => {
        const id = stored.job.id
        return desktopJob(stored, now, artifacts.has(id), positions.get(id))
      })
      .reverse()
  }

  /** 返回任务摘要及其执行尝试和事件时间线。 */
  function getDesktopDetail(id: string): DesktopJobDetail | null {
    const stored = jobs.find((entry) => entry.job.id === id)
    if (!stored) {
      return null
    }
    const attempts = store.listAttempts(id)
    const index = orderedQueue().indexOf(stored)
    return {
      attempts,
      events: store.listEvents(id),
      job: desktopJob(
        stored,
        Date.now(),
        attempts.at(-1)?.hasArtifact === true,
        index === -1 ? undefined : index + 1,
      ),
    }
  }

  /** 聚合统计未删除的任务。 */
  function statistics(query?: DesktopJobStatisticsQuery): DesktopJobStatistics {
    return store.getStatistics(query)
  }

  /** 持久化等待任务的暂停状态并记录操作。 */
  function setPaused(
    stored: JobRecord,
    paused: boolean,
    actor: string,
  ): boolean {
    if (
      stored.job.status !== 'queued' ||
      Boolean(stored.metadata.paused) === paused
    ) {
      return false
    }
    commit(
      stored,
      {
        ...stored,
        job: {
          ...stored.job,
          sequence: stored.job.sequence + 1,
          updatedAt: Date.now(),
        },
        metadata: { ...stored.metadata, paused: paused || undefined },
      },
      { event: { actor, eventType: paused ? 'paused' : 'resumed' } },
    )
    if (!paused) {
      wake()
    }
    return true
  }

  /** 在队列中校验并应用工作区的状态操作。 */
  function actDesktop(
    owner: string,
    id: string,
    action: JobStateAction,
  ): boolean {
    const stored = jobs.find((entry) => entry.job.id === id)
    if (!stored || stopped) {
      return false
    }
    const { status } = stored.job
    switch (action) {
      case 'cancel':
        if (
          stored.cancelRequested ||
          (status !== 'queued' &&
            status !== 'rendering' &&
            status !== 'previewing')
        ) {
          return false
        }
        cancelRecord(stored, owner)
        return true
      case 'pause':
        return setPaused(stored, true, owner)
      case 'remove':
        return remove(id)
      case 'resume':
        return setPaused(stored, false, owner)
    }
  }

  /**
   * 编辑等待中任务的打印参数；模板与数据保持不变。
   * 参数经请求契约校验，已审阅的排版产物随之失效，执行时按新参数重新渲染。
   *
   * @returns 任务不存在、未在排队、版本已变化或内容不可用时返回 `false`。
   */
  function editDesktop(
    owner: string,
    id: string,
    changes: JobEditInput,
  ): boolean {
    const stored = jobs.find((entry) => entry.job.id === id)
    if (
      !stored ||
      stopped ||
      stored.job.status !== 'queued' ||
      (changes.expectedSequence !== undefined &&
        stored.job.sequence !== changes.expectedSequence)
    ) {
      return false
    }
    const request = store.loadRequest(id)
    if (!request) {
      return false
    }
    const draft = { ...request }
    if (changes.copies !== undefined) {
      draft.copies = changes.copies
    }
    if (changes.printerName !== undefined) {
      draft.printerName = changes.printerName
    }
    if (changes.options !== undefined) {
      draft.options = changes.options
    }
    const normalized = parsePrintRequest(draft, currentLimits())
    const next: JobRecord = {
      ...stored,
      job: {
        ...stored.job,
        printerName: normalized.printerName,
        sequence: stored.job.sequence + 1,
        updatedAt: Date.now(),
      },
      metadata: {
        ...stored.metadata,
        copies: normalized.copies,
        options: normalized.options,
      },
    }
    commit(stored, next, {
      event: {
        actor: owner,
        detail: {
          copies: normalized.copies,
          options: normalized.options,
          printerName: normalized.printerName,
        },
        eventType: 'updated',
      },
    })
    reviewedPrints.delete(id)
    return true
  }

  /**
   * 调整等待中任务在队列中的位置；仅排队任务（含已暂停）可移动。
   *
   * @returns 任务不存在、未在排队或已停止时返回 `false`。
   */
  function reorderDesktop(id: string, target: JobReorderTarget): boolean {
    const stored = jobs.find((entry) => entry.job.id === id)
    if (!stored || stopped || stored.job.status !== 'queued') {
      return false
    }
    const waiting = orderedQueue()
    const index = waiting.indexOf(stored)
    let targetIndex: number
    if (target === 'top') {
      targetIndex = 0
    } else if (target === 'up') {
      targetIndex = Math.max(index - 1, 0)
    } else {
      targetIndex = Math.min(index + 1, waiting.length - 1)
    }
    if (targetIndex === index) {
      return true
    }
    waiting.splice(targetIndex, 0, ...waiting.splice(index, 1))
    store.reorder(waiting.map((entry) => entry.job.id))
    waiting.forEach((entry, position) => {
      entry.queuePosition = position + 1
    })
    publishChange(stored.owner)
    return true
  }

  /** 读取任务执行尝试保存的渲染产物，供工作区预览。 */
  function getDesktopArtifact(id: string, attemptId: string): Buffer | null {
    return store.loadArtifact(id, attemptId)
  }

  /**
   * 以任务快照中的模板和数据创建新任务，新任务通过 `previousJobId` 关联来源。
   * `retry` 用于失败或结果不确定的任务，`reprint` 用于已提交或已取消的任务。
   *
   * @returns 新任务快照；状态不允许或内容已过期时返回 null。
   */
  function reprint(
    owner: string,
    id: string,
    action: JobResubmitAction,
    overrides: JobOverrides = {},
  ): null | PrintJob {
    const stored = jobs.find((entry) => entry.job.id === id)
    if (!stored || stopped || !canReprint(stored, Date.now())) {
      return null
    }
    const { status } = stored.job
    const allowed =
      action === 'retry'
        ? status === 'failed' || status === 'unknown'
        : status === 'submitted' || status === 'canceled'
    const request = allowed ? store.loadRequest(id) : null
    if (!request) {
      return null
    }
    return enqueue(
      owner,
      {
        ...request,
        copies: overrides.copies ?? request.copies,
        idempotencyKey: uuidv7(),
        printerName: overrides.printerName ?? request.printerName,
      },
      id,
    )
  }

  function list(owner?: string): PrintJob[] {
    return jobs
      .filter((entry) => owner === undefined || entry.owner === owner)
      .map(snapshot)
      .reverse()
  }

  /** 按信任隔离查询任务快照；可按阶段过滤并限制数量，结果按创建时间倒序。 */
  function listJobs(
    owner: string,
    params: { limit?: number; status?: PrintJob['status'] } = {},
  ): PrintJob[] {
    const filtered = jobs
      .filter(
        (entry) =>
          entry.owner === owner &&
          (params.status === undefined || entry.job.status === params.status),
      )
      .map(snapshot)
      .reverse()
    return params.limit === undefined
      ? filtered
      : filtered.slice(0, params.limit)
  }

  function get(owner: string, id: string): null | PrintJob {
    const stored = jobs.find(
      (entry) => entry.owner === owner && entry.job.id === id,
    )
    return stored ? snapshot(stored) : null
  }

  /**
   * 取消排队、渲染或等待预览确认的任务；渲染完成后不再提交已取消的任务。
   *
   * @returns 取消后的任务快照；任务不存在时返回 `null`。
   * @throws 任务正在提交或已结束，无法取消时抛出 `PrintQueueError('conflict')`。
   */
  function cancel(owner: string, id: string): null | PrintJob {
    const stored = jobs.find(
      (entry) => entry.owner === owner && entry.job.id === id,
    )
    return stored ? cancelRecord(stored, owner) : null
  }

  function cancelRecord(stored: JobRecord, actor: string): PrintJob {
    const status = stored.job.status
    if (status === 'submitting' || isTerminalStatus(status)) {
      throw new PrintQueueError('conflict', 'Job is no longer cancellable')
    }
    if (status === 'previewing') {
      update(stored, { status: 'canceled' }, { actor })
      previewAbort?.abort()
    } else if (status === 'rendering') {
      if (!stored.cancelRequested) {
        update(stored, {}, { actor, cancelRequested: true })
      }
    } else {
      update(stored, { status: 'canceled' }, { actor })
      reviewedPrints.delete(stored.job.id)
      maintainRetention()
    }
    return snapshot(stored)
  }

  function remove(id: string): boolean {
    const index = jobs.findIndex((entry) => entry.job.id === id)
    const stored = jobs[index]
    if (!stored || !isTerminalStatus(stored.job.status)) {
      return false
    }
    removeTerminalJob(stored, index)
    scheduleRetention()
    return true
  }

  /** 留下去重收据，再从队列移除终态记录。 */
  function removeTerminalJob(stored: JobRecord, index: number): void {
    store.remove(stored.job.id)
    jobs.splice(index, 1)
    publishChange(stored.owner)
  }

  /** 剥离超期终态任务的打印内容，保留状态和摘要。 */
  function pruneExpiredContent(now: number): void {
    for (const stored of jobs) {
      if (
        stored.hasContent &&
        isTerminalStatus(stored.job.status) &&
        stored.job.updatedAt + retention.terminalTtlMs <= now
      ) {
        store.pruneContent(stored.job.id)
        stored.hasContent = false
        publishChange(stored.owner)
      }
    }
  }

  /** 按更新时间返回可自动淘汰的终态任务。 */
  function oldestTerminalJobs(count: number): JobRecord[] {
    return jobs
      .filter((stored) => isTerminalStatus(stored.job.status))
      .sort((first, second) => first.job.updatedAt - second.job.updatedAt)
      .slice(0, count)
  }

  /** 删除指定结束时段内的终态记录，不影响等待或执行中的任务。 */
  function clearHistory(from: number, to: number): number {
    let count = 0
    const owners = new Set<string>()
    try {
      for (let index = jobs.length - 1; index >= 0; index--) {
        const stored = jobs[index]
        if (
          stored &&
          isTerminalStatus(stored.job.status) &&
          stored.job.updatedAt >= from &&
          stored.job.updatedAt <= to
        ) {
          store.remove(stored.job.id)
          jobs.splice(index, 1)
          owners.add(stored.owner)
          count++
        }
      }
    } finally {
      for (const owner of owners) {
        publishChange(owner)
      }
    }
    return count
  }

  /** 淘汰超出保留上限的终态记录，并剥离剩余记录的过期内容。 */
  function enforceRetention(now: number): void {
    const historyTtlMs = options.historyTtlMs?.()
    if (historyTtlMs !== undefined) {
      clearHistory(-Infinity, now - historyTtlMs)
    }
    const terminalCount = jobs.filter((stored) =>
      isTerminalStatus(stored.job.status),
    ).length
    const overflow = Math.max(terminalCount - retention.maxTerminalJobs, 0)
    for (const stored of oldestTerminalJobs(overflow)) {
      removeTerminalJob(stored, jobs.indexOf(stored))
    }
    pruneExpiredContent(now)
  }

  /** 安排下一次过期清理，无需等待新任务或重启。 */
  function scheduleRetention(retry = false): void {
    clearTimeout(retentionTimer)
    if (stopped) {
      return
    }
    let nextExpiry = Infinity
    const historyTtlMs = options.historyTtlMs?.()
    for (const stored of jobs) {
      if (isTerminalStatus(stored.job.status)) {
        const ttl = Math.min(
          historyTtlMs ?? Infinity,
          stored.hasContent ? retention.terminalTtlMs : Infinity,
        )
        nextExpiry = Math.min(nextExpiry, stored.job.updatedAt + ttl)
      }
    }
    const delay = retry ? RETENTION_RETRY_MS : nextExpiry - Date.now()
    if (Number.isFinite(delay)) {
      retentionTimer = setTimeout(
        maintainRetention,
        Math.max(0, Math.min(delay, MAX_TIMER_MS)),
      )
      retentionTimer.unref()
    }
  }

  /** 执行保留策略；存储暂时不可用时记录异常并稍后重试。 */
  function maintainRetention(): void {
    if (stopped) {
      return
    }
    try {
      enforceRetention(Date.now())
    } catch (error) {
      scheduleRetention(true)
      onError(error)
      return
    }
    scheduleRetention()
  }

  function findSubmission(owner: string, key: string): JobReceipt | undefined {
    return (
      jobs.find(
        (entry) => entry.owner === owner && entry.idempotencyKey === key,
      ) ?? store.findRemoved(owner, key)
    )
  }

  /** 以外部请求摘要查询已接收任务，便于在重新选择打印机前去重。 */
  function getSubmission(
    owner: string,
    key: string,
    digest: string,
  ): PrintJob | undefined {
    const existing = findSubmission(owner, key)
    if (!existing) {
      return undefined
    }
    if (existing.requestDigest !== digest) {
      throw new PrintQueueError(
        'conflict',
        'Idempotency key already belongs to a different request',
      )
    }
    return snapshot(existing)
  }

  /** 以持久化使用的 JSON 表示校验、去重并入队。 */
  function enqueue(
    owner: string,
    value: unknown,
    previousJobId?: string,
    submissionDigest?: string,
    reviewed?: Prepared,
  ): PrintJob {
    if (stopped) {
      throw new Error('Print queue is stopped')
    }
    const request = parsePrintRequest(value)
    const existing = findSubmission(owner, request.idempotencyKey)
    if (!existing) {
      parsePrintRequest(request, currentLimits())
    }

    let serialized: string
    try {
      serialized = JSON.stringify(request)
    } catch {
      throw new ProtocolError(
        'INVALID_PARAMS',
        'Print request must be JSON serializable',
      )
    }
    if (!existing && Buffer.byteLength(serialized) > limits.maxJobBytes) {
      throw new PrintQueueError('size', 'Print request is too large')
    }

    const normalized = parsePrintRequest(
      JSON.parse(serialized),
      existing ? undefined : currentLimits(),
    )
    const requestDigest = submissionDigest ?? digestRequest(normalized)
    if (existing) {
      if (existing.requestDigest !== requestDigest) {
        throw new PrintQueueError(
          'conflict',
          'Idempotency key already belongs to a different request',
        )
      }
      return snapshot(existing)
    }
    // 已审阅产物仅驻留内存；限制同时等待提交的份数，避免累积大 PDF。
    if (reviewed && reviewedPrints.size >= 4) {
      throw new PrintQueueError('full', 'Reviewed print queue is full')
    }
    const now = Date.now()
    const stored: JobRecord = {
      hasContent: true,
      idempotencyKey: normalized.idempotencyKey,
      job: {
        createdAt: now,
        id: uuidv7(),
        printerName: normalized.printerName,
        sequence: 1,
        source: owner,
        status: 'queued',
        updatedAt: now,
        warnings: [],
      },
      metadata: {
        ...jobMetadata(normalized),
        ...(previousJobId ? { previousJobId } : {}),
      },
      owner,
      queuePosition: nextQueuePosition(),
      requestDigest,
    }
    if (jobs.length >= limits.maxJobs) {
      const required = jobs.length - limits.maxJobs + 1
      const targets = oldestTerminalJobs(required)
      if (targets.length < required) {
        throw new PrintQueueError('full', 'Print queue is full')
      }
      for (const target of targets) {
        removeTerminalJob(target, jobs.indexOf(target))
      }
      scheduleRetention()
    }
    store.create(stored, normalized, { actor: owner, eventType: 'queued' })
    jobs.push(stored)
    if (reviewed) {
      reviewedPrints.set(stored.job.id, reviewed)
    }
    publishChange(stored.owner)
    wake()
    return snapshot(stored)
  }

  /** 提交未经审阅的原始请求，由队列处理预览与执行。 */
  function submit(
    owner: string,
    request: unknown,
    previousJobId?: string,
    digest?: string,
  ): PrintJob {
    return enqueue(owner, request, previousJobId, digest)
  }

  /** 将工作区内已审阅的同一份版面入队；进程重启后仍按原请求重新预览。 */
  function submitReviewed(
    owner: string,
    request: PrintRequest,
    prepared: Prepared,
  ): PrintJob {
    return enqueue(owner, request, undefined, undefined, prepared)
  }

  /** 判断条目是否可执行；已剥离内容的任务不可能处于待处理阶段。 */
  function isExecutable(entry: JobRecord): boolean {
    return (
      entry.job.status === 'queued' &&
      !entry.metadata.paused &&
      entry.hasContent
    )
  }

  /** 返回队列顺序最靠前的可执行任务。 */
  function nextExecutableJob(): JobRecord | undefined {
    let candidate: JobRecord | undefined
    for (const stored of jobs) {
      if (!isExecutable(stored)) {
        continue
      }
      if (
        !candidate ||
        (stored.queuePosition ?? 0) < (candidate.queuePosition ?? 0)
      ) {
        candidate = stored
      }
    }
    return candidate
  }

  /** 返回新任务的持久化排序值。 */
  function nextQueuePosition(): number {
    let max = 0
    for (const stored of jobs) {
      if (
        !isTerminalStatus(stored.job.status) &&
        (stored.queuePosition ?? 0) > max
      ) {
        max = stored.queuePosition ?? 0
      }
    }
    return max + 1
  }

  /** 启动时归一化未结束任务的队列顺序。 */
  function normalizeQueuePositions(): void {
    const pending = orderedQueue()
    const changed = pending.some(
      (entry, index) => entry.queuePosition !== index + 1,
    )
    if (!changed) {
      return
    }
    try {
      store.reorder(pending.map((entry) => entry.job.id))
    } catch (error) {
      onError(error)
      return
    }
    pending.forEach((entry, index) => {
      entry.queuePosition = index + 1
    })
  }

  /** 保存渲染产物供详情查看；失败只报告，不影响打印。 */
  function archive(stored: JobRecord, prepared: Prepared): void {
    try {
      const content = executor.toArtifact?.(prepared)
      if (content && stored.attemptId) {
        store.saveArtifact(stored.attemptId, content, prepared.format)
      }
    } catch (error) {
      onError(error)
    }
  }

  /** 在调用系统前等待用户确认；取消后不产生打印副作用。 */
  async function confirmPrint(
    stored: JobRecord,
    request: PrintRequest,
    prepared: Prepared,
  ): Promise<void | { prepared: Prepared; request: PrintRequest }> {
    const controller = new AbortController()
    previewAbort = controller
    try {
      update(stored, { status: 'previewing' }, { pages: prepared.pages })
      return await executor.preview(prepared, request, controller.signal)
    } finally {
      previewAbort = undefined
    }
  }

  async function processQueue(): Promise<void> {
    if (running || stopped) {
      return
    }
    running = true
    try {
      while (!stopped) {
        const stored = nextExecutableJob()
        if (!stored) {
          break
        }
        try {
          // 读取已提交参数与登记渲染之间不让出执行权；之后编辑必须拒绝。
          let request = store.loadRequest(stored.job.id)
          if (!request) {
            store.pruneContent(stored.job.id)
            stored.hasContent = false
            throw new PrintPreparationError('Print content is unavailable')
          }
          update(stored, { status: 'rendering' })
          const printers = await executor.listPrinters()
          if (abandoned) {
            return
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }
          const requestedPrinter = request.printerName
          if (
            (reviewedPrints.has(stored.job.id) ||
              request.options?.mode === 'silent') &&
            !printers.some((printer) => printer.name === requestedPrinter)
          ) {
            throw new Error('Selected printer is unavailable')
          }
          const reviewed = reviewedPrints.get(stored.job.id)
          let prepared = reviewed ?? (await executor.prepare(request))
          if (abandoned) {
            return
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled', warnings: prepared.warnings })
            continue
          }
          if (prepared.warnings.length > 0) {
            update(stored, { warnings: prepared.warnings })
            const policy =
              typeof options.warningPolicy === 'function'
                ? options.warningPolicy()
                : options.warningPolicy
            if (policy !== 'allow') {
              archive(stored, prepared)
              throw new Error(
                'Rendering produced warnings; printing was stopped',
              )
            }
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }

          if (!reviewed && request.options?.mode !== 'silent') {
            if (stopped) {
              update(stored, { status: 'canceled' })
              return
            }
            const result = await confirmPrint(stored, request, prepared)
            if (result && !stored.cancelRequested && !stopped) {
              request = parsePrintRequest(
                {
                  ...request,
                  copies: result.request.copies,
                  options: result.request.options,
                  printerName: result.request.printerName,
                },
                currentLimits(),
              )
              prepared = result.prepared
              const job = {
                ...stored.job,
                printerName: request.printerName,
                sequence: stored.job.sequence + 1,
                updatedAt: Date.now(),
                warnings: prepared.warnings,
              }
              commit(
                stored,
                {
                  ...stored,
                  job,
                  metadata: {
                    ...stored.metadata,
                    copies: request.copies,
                    options: request.options,
                    pages: prepared.pages,
                  },
                },
                {
                  attempt: stored.attemptId
                    ? {
                        id: stored.attemptId,
                        kind: 'stage',
                        pages: prepared.pages,
                        status: 'previewing',
                        warnings: prepared.warnings,
                      }
                    : undefined,
                  event: {
                    actor: 'desktop',
                    detail: {
                      copies: request.copies,
                      options: request.options,
                      printerName: request.printerName,
                    },
                    eventType: 'updated',
                  },
                },
              )
            }
            if (!stopped && !stored.cancelRequested) {
              const availablePrinters = await executor.listPrinters()
              const selectedPrinter = request.printerName
              if (
                !availablePrinters.some(
                  (printer) => printer.name === selectedPrinter,
                )
              ) {
                throw new Error('Selected printer is unavailable')
              }
            }
          }
          if (abandoned) {
            return
          }
          if (stopped && stored.job.status === 'previewing') {
            update(stored, { status: 'canceled' })
            return
          }
          if (stored.job.status === 'canceled') {
            continue
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }
          archive(stored, prepared)
          if (prepared.warnings.length > 0) {
            const policy =
              typeof options.warningPolicy === 'function'
                ? options.warningPolicy()
                : options.warningPolicy
            if (policy !== 'allow') {
              throw new Error(
                'Rendering produced warnings; printing was stopped',
              )
            }
          }
          update(stored, { status: 'submitting' }, { pages: prepared.pages })
          await executor.submit(prepared, request)
          if (!abandoned) {
            update(stored, { status: 'submitted' })
            try {
              options.onSubmitted?.(request.printerName)
            } catch (error) {
              onError(error)
            }
          }
        } catch (error) {
          if (abandoned) {
            return
          }
          if (stored.job.status === 'canceled') {
            continue
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }
          let status: PrintJob['status'] = 'failed'
          if (error instanceof PrintCanceledError) {
            status = 'canceled'
          } else if (
            stored.job.status === 'submitting' &&
            !(error instanceof PrintPreparationError)
          ) {
            status = 'unknown'
          }
          update(stored, {
            error: error instanceof Error ? error.message : 'Print failed',
            status,
          })
        } finally {
          reviewedPrints.delete(stored.job.id)
          if (!abandoned) {
            maintainRetention()
          }
        }
      }
    } finally {
      running = false
    }
  }

  for (const stored of jobs) {
    if (stored.job.status === 'rendering') {
      update(stored, { status: stored.cancelRequested ? 'canceled' : 'queued' })
    } else if (stored.job.status === 'previewing') {
      update(stored, { status: 'canceled' })
    } else if (stored.job.status === 'submitting') {
      update(stored, {
        error: 'Client stopped while submitting to the system queue',
        status: 'unknown',
      })
    }
  }
  normalizeQueuePositions()
  maintainRetention()
  queueMicrotask(wake)

  /** 停止接收和调度任务，宽限期过后忽略执行器的迟到结果。 */
  function stop(graceMs = STOP_GRACE_MS): Promise<void> {
    if (!Number.isFinite(graceMs) || graceMs < 0 || graceMs > MAX_TIMER_MS) {
      throw new RangeError(
        'Stop grace must be a valid non-negative timer interval',
      )
    }
    if (stopping) {
      return stopping
    }
    stopped = true
    reviewedPrints.clear()
    previewAbort?.abort()
    clearTimeout(retentionTimer)
    if (!running || graceMs === 0) {
      abandoned = true
      return (stopping = Promise.resolve())
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    stopping = Promise.race([
      active,
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          abandoned = true
          resolve()
        }, graceMs)
      }),
    ]).finally(() => clearTimeout(timer))
    return stopping
  }

  return {
    actDesktop,
    cancel,
    clearHistory,
    editDesktop,
    get,
    getDesktopArtifact,
    getDesktopDetail,
    getSubmission,
    /** 判断是否仍有等待或执行中的任务。 */
    hasUnfinishedJobs: () =>
      jobs.some(({ job }) => !isTerminalStatus(job.status)),
    get limits() {
      return currentLimits()
    },
    list,
    listDesktop,
    listJobs,
    maintainRetention,
    remove,
    reorderDesktop,
    reprint,
    get retention() {
      return { ...retention }
    },
    statistics,
    stop,
    submit,
    submitReviewed,
  }
}
