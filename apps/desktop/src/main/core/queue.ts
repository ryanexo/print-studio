import type { PrintLimits } from '@printstack/print-client/contracts'

import {
  parsePrintRequest,
  resolvePrintLimits,
} from '@printstack/print-client/contracts'
import { ProtocolError } from '@printstack/protocol'
import stringify from 'fast-json-stable-stringify'
import { createHash } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'

import type {
  DesktopJob,
  JobAction,
  JobOverrides,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@/shared/contracts'

/** 持久化的任务包含执行所需的内容与调用方身份。 */
export interface StoredJob extends JobReceipt {
  /** 渲染结束前收到的取消请求，重启时也必须生效。 */
  cancelRequested?: true
  desktop?: Omit<DesktopJob, keyof PrintJob>
  /** 执行所需的打印请求；过期终态任务剥离后省略。 */
  request?: PrintRequest
}

/** 用于去重的记录；任务淘汰后只保留快照和请求摘要。 */
export interface JobReceipt {
  /** 提交去重键；内容过期剥离后仍用于识别重复提交。 */
  idempotencyKey: string
  job: PrintJob
  owner: string
  /** 用于比较已经剥离内容的请求；旧记录可能没有摘要。 */
  requestDigest?: string
}

/** 终态任务的内容与记录保留策略。 */
export interface JobRetention {
  /** 队列中保留的最大终态任务数，超出时按更新时间淘汰最老的记录。 */
  maxTerminalJobs: number
  /** 终态任务内容保留时长（毫秒），超期后剥离内容仅保留快照。 */
  terminalTtlMs: number
}

/** 默认保留策略：终态记录最多 200 条，内容保留 7 天。 */
export const DEFAULT_JOB_RETENTION: Readonly<JobRetention> = Object.freeze({
  maxTerminalJobs: 200,
  terminalTtlMs: 7 * 24 * 60 * 60 * 1000,
})

/** 不再执行的任务状态；保留策略只作用于这些记录。 */
const terminalStatuses: readonly PrintJob['status'][] = Object.freeze([
  'canceled',
  'failed',
  'submitted',
  'unknown',
])

function isTerminalStatus(status: PrintJob['status']): boolean {
  return terminalStatuses.includes(status)
}

/** 校验并合并开发者提供的保留策略。 */
export function resolveJobRetention(
  value: Partial<JobRetention> = {},
): JobRetention {
  const merged = { ...DEFAULT_JOB_RETENTION, ...value }
  if (
    !Number.isInteger(merged.maxTerminalJobs) ||
    merged.maxTerminalJobs < 1 ||
    !Number.isInteger(merged.terminalTtlMs) ||
    merged.terminalTtlMs < 1
  ) {
    throw new RangeError('Retention values must be positive integers')
  }
  return merged
}

/** 任务持久化接口；单条更新须在返回前持久提交。 */
export interface JobRepository {
  findRemoved(owner: string, idempotencyKey: string): JobReceipt | undefined
  load(): StoredJob[]
  /** 原子移除历史条目并保留用于去重的快照。 */
  remove(receipt: JobReceipt): void
  save(job: StoredJob): void
}

/** 渲染结果及供预览、提交共用的产物。 */
export interface PreparedPrint {
  content: string
  pages?: number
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
  ): Promise<void>
  submit(prepared: Prepared, request: PrintRequest): Promise<void>
}

/** 在设备调用前确定失败时使用，表示没有产生打印副作用。 */
export class PrintPreparationError extends Error {}

/** 实际分页后所选范围越界，或奇偶页筛选结果为空。 */
export class PrintPageSelectionError extends PrintPreparationError {}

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

/** 计算规范化请求摘要；字段顺序不同的 JSON 对象共享同一摘要。 */
function digestRequest(request: PrintRequest): string {
  return createHash('sha256').update(stringify(request)).digest('hex')
}

/** 创建持久任务队列并恢复上次未完成的任务。 */
export function createJobQueue<Prepared extends PreparedPrint>(
  repository: JobRepository,
  executor: PrintExecutor<Prepared>,
  options: {
    limits?: Partial<PrintLimits>
    onChange?: (owner: string) => void
    onError?: (error: unknown) => void
    /** 终态任务的内容与记录保留策略。 */
    retention?: Partial<JobRetention>
    /** `block` 遇到渲染警告时停止打印，`allow` 记录警告后继续提交。 */
    warningPolicy?: 'allow' | 'block' | (() => 'allow' | 'block')
  } = {},
) {
  const limits = resolvePrintLimits(options.limits)
  const onError = options.onError ?? console.error
  const retention = resolveJobRetention(options.retention)
  const jobs = repository.load()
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

  function update(
    stored: StoredJob,
    patch: Partial<Pick<PrintJob, 'error' | 'status' | 'warnings'>>,
    cancelRequested = stored.cancelRequested,
    pages = stored.desktop?.pages,
  ): void {
    const job = {
      ...stored.job,
      ...patch,
      sequence: stored.job.sequence + 1,
      updatedAt: Date.now(),
    }
    const pending = isTerminalStatus(job.status) ? undefined : cancelRequested
    const events: NonNullable<DesktopJob['events']> = [
      ...(stored.desktop?.events ?? [
        { at: stored.job.updatedAt, state: stored.job.status },
      ]),
    ]
    const desktop = {
      ...jobMetadata(stored.request),
      ...stored.desktop,
      events,
      pages,
      paused: isTerminalStatus(job.status) ? undefined : stored.desktop?.paused,
    }
    if (
      job.status !== stored.job.status ||
      (pending && !stored.cancelRequested)
    ) {
      events.push({
        at: job.updatedAt,
        state:
          pending && job.status === stored.job.status
            ? 'cancelPending'
            : job.status,
      })
    }
    repository.save({ ...stored, cancelRequested: pending, desktop, job })
    stored.desktop = desktop
    stored.job = job
    stored.cancelRequested = pending
    publishChange(stored.owner)
  }

  function snapshot(stored: JobReceipt): PrintJob {
    return structuredClone(stored.job)
  }

  /** 返回工作区摘要，不传输原始打印内容。 */
  function listDesktop(): DesktopJob[] {
    const now = Date.now()
    return jobs
      .map((stored) =>
        structuredClone({
          ...(stored.desktop ?? jobMetadata(stored.request)),
          ...stored.job,
          cancelPending: Boolean(stored.cancelRequested),
          canReprint: Boolean(
            isTerminalStatus(stored.job.status) &&
            stored.request &&
            stored.job.updatedAt + retention.terminalTtlMs > now,
          ),
        }),
      )
      .reverse()
  }

  /** 提取可在打印内容过期后保留的任务参数。 */
  function jobMetadata(
    request?: PrintRequest,
  ): Omit<DesktopJob, keyof PrintJob> {
    if (!request) {
      return {}
    }
    const name =
      request.document && 'name' in request.document
        ? request.document.name
        : undefined
    return {
      copies: request.copies,
      format: request.content?.type ?? 'template',
      name: typeof name === 'string' ? name.trim().slice(0, 256) : undefined,
      options: request.options,
      pages: request.document?.pages.length,
    }
  }

  /** 持久化等待任务的暂停状态并记录操作。 */
  function setPaused(stored: StoredJob, paused: boolean): boolean {
    if (
      stored.job.status !== 'queued' ||
      Boolean(stored.desktop?.paused) === paused
    ) {
      return false
    }
    const at = Date.now()
    const events: NonNullable<DesktopJob['events']> = [
      ...(stored.desktop?.events ?? [
        { at: stored.job.updatedAt, state: stored.job.status },
      ]),
      { at, state: paused ? 'paused' : 'resumed' },
    ]
    const desktop = {
      ...jobMetadata(stored.request),
      ...stored.desktop,
      events,
      paused,
    }
    const job = {
      ...stored.job,
      sequence: stored.job.sequence + 1,
      updatedAt: at,
    }
    repository.save({ ...stored, desktop, job })
    stored.desktop = desktop
    stored.job = job
    publishChange(stored.owner)
    if (!paused) {
      wake()
    }
    return true
  }

  /** 在队列中校验并应用工作区操作。 */
  function actDesktop(
    owner: string,
    id: string,
    action: JobAction,
    overrides?: JobOverrides,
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
        return Boolean(cancel(stored.owner, id))
      case 'pause':
        return setPaused(stored, true)
      case 'remove':
        return remove(id)
      case 'reprint':
      case 'retry': {
        const allowed =
          action === 'retry'
            ? status === 'failed' || status === 'unknown'
            : status === 'submitted' || status === 'canceled'
        if (
          !allowed ||
          !stored.request ||
          stored.job.updatedAt + retention.terminalTtlMs <= Date.now()
        ) {
          return false
        }
        submit(
          owner,
          {
            ...stored.request,
            copies: overrides?.copies ?? stored.request.copies,
            idempotencyKey: uuidv7(),
            printerName: overrides?.printerName ?? stored.request.printerName,
          },
          id,
        )
        return true
      }
      case 'resume':
        return setPaused(stored, false)
    }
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
    if (!stored) {
      return null
    }
    const status = stored.job.status
    if (status === 'submitting' || isTerminalStatus(status)) {
      throw new PrintQueueError('conflict', 'Job is no longer cancellable')
    }
    if (status === 'previewing') {
      update(stored, { status: 'canceled' })
      previewAbort?.abort()
    } else if (status === 'rendering') {
      if (!stored.cancelRequested) {
        update(stored, {}, true)
      }
    } else {
      update(stored, { status: 'canceled' })
      reviewedPrints.delete(id)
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

  /** 留下独立的去重快照，再从队列移除终态记录。 */
  function removeTerminalJob(stored: StoredJob, index: number): void {
    repository.remove({
      idempotencyKey: stored.idempotencyKey,
      job: stored.job,
      owner: stored.owner,
      requestDigest: stored.requestDigest,
    })
    jobs.splice(index, 1)
    publishChange(stored.owner)
  }

  /** 剥离超期终态任务的打印内容，保留状态和摘要。 */
  function pruneExpiredContent(now: number): void {
    for (const stored of jobs) {
      if (
        stored.request === undefined ||
        !isTerminalStatus(stored.job.status) ||
        stored.job.updatedAt + retention.terminalTtlMs > now
      ) {
        continue
      }
      const desktop = stored.desktop ?? jobMetadata(stored.request)
      repository.save({ ...stored, desktop, request: undefined })
      stored.desktop = desktop
      stored.request = undefined
    }
  }

  /** 按更新时间返回可自动淘汰的终态任务。 */
  function oldestTerminalJobs(count: number): StoredJob[] {
    return jobs
      .filter((stored) => isTerminalStatus(stored.job.status))
      .sort((first, second) => first.job.updatedAt - second.job.updatedAt)
      .slice(0, count)
  }

  /** 淘汰超出保留上限的终态记录，并剥离剩余记录的过期内容。 */
  function enforceRetention(now: number): void {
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
    for (const stored of jobs) {
      if (stored.request !== undefined && isTerminalStatus(stored.job.status)) {
        nextExpiry = Math.min(
          nextExpiry,
          stored.job.updatedAt + retention.terminalTtlMs,
        )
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
      ) ?? repository.findRemoved(owner, key)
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
    if (
      existing.requestDigest !== undefined &&
      existing.requestDigest !== digest
    ) {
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
      parsePrintRequest(request, limits)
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
      existing ? undefined : limits,
    )
    const requestDigest = submissionDigest ?? digestRequest(normalized)
    if (existing) {
      if (
        existing.requestDigest !== undefined &&
        existing.requestDigest !== requestDigest
      ) {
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
    const stored: StoredJob = {
      desktop: {
        ...jobMetadata(normalized),
        events: [{ at: now, state: 'queued' }],
        previousJobId,
      },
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
      owner,
      request: normalized,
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
    jobs.push(stored)
    try {
      repository.save(stored)
    } catch (error) {
      jobs.pop()
      throw error
    }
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
  function isExecutable(
    entry: StoredJob,
  ): entry is StoredJob & { job: PrintJob; request: PrintRequest } {
    return (
      entry.job.status === 'queued' &&
      !entry.desktop?.paused &&
      entry.request !== undefined
    )
  }

  /** 在调用系统前等待用户确认；取消后不产生打印副作用。 */
  async function confirmPrint(
    stored: StoredJob & { request: PrintRequest },
    prepared: Prepared,
  ): Promise<void> {
    const controller = new AbortController()
    previewAbort = controller
    try {
      update(
        stored,
        { status: 'previewing' },
        undefined,
        prepared.pages ?? stored.desktop?.pages,
      )
      await executor.preview(prepared, stored.request, controller.signal)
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
        const stored = jobs.find(isExecutable)
        if (!stored) {
          break
        }
        try {
          update(stored, { status: 'rendering' })
          const printers = await executor.listPrinters()
          if (abandoned) {
            return
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }
          if (
            !printers.some(
              (printer) => printer.name === stored.request.printerName,
            )
          ) {
            throw new Error('Selected printer is unavailable')
          }
          const reviewed = reviewedPrints.get(stored.job.id)
          const prepared = reviewed ?? (await executor.prepare(stored.request))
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
              throw new Error(
                'Rendering produced warnings; printing was stopped',
              )
            }
          }
          if (stored.cancelRequested) {
            update(stored, { status: 'canceled' })
            continue
          }

          if (!reviewed && stored.request.options?.mode !== 'silent') {
            if (stopped) {
              update(stored, { status: 'canceled' })
              return
            }
            await confirmPrint(stored, prepared)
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
          update(
            stored,
            { status: 'submitting' },
            undefined,
            prepared.pages ?? stored.desktop?.pages,
          )
          await executor.submit(prepared, stored.request)
          if (!abandoned) {
            update(stored, { status: 'submitted' })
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
    if (stored.request !== undefined && stored.requestDigest === undefined) {
      stored.requestDigest = digestRequest(parsePrintRequest(stored.request))
    }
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
    get,
    getSubmission,
    get limits() {
      return { ...limits }
    },
    list,
    listDesktop,
    listJobs,
    remove,
    get retention() {
      return { ...retention }
    },
    stop,
    submit,
    submitReviewed,
  }
}
