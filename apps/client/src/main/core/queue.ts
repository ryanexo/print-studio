import type { PrintLimits } from '@printstack/print-protocol'

import {
  parsePrintRequest,
  ProtocolError,
  resolvePrintLimits,
} from '@printstack/print-protocol'
import stringify from 'fast-json-stable-stringify'
import { v7 as uuidv7 } from 'uuid'

import type { PrinterInfo, PrintJob, PrintRequest } from '@/shared/contracts'

/** 持久化的任务包含执行所需的内容与调用方身份。 */
export interface StoredJob {
  job: PrintJob
  owner: string
  request: PrintRequest
}

/** 任务持久化接口；单条更新须在返回前持久提交。 */
export interface JobRepository {
  load(): StoredJob[]
  remove(id: string): void
  save(job: StoredJob): void
}

/** 渲染与设备提交由宿主注入，队列负责状态及恢复。 */
export interface PrintExecutor {
  listPrinters(): Promise<PrinterInfo[]>
  prepare(
    request: PrintRequest,
  ): Promise<{ content: string; warnings: string[] }>
  submit(content: string, request: PrintRequest): Promise<void>
}

/** 在设备调用前确定失败时使用，表示没有产生打印副作用。 */
export class PrintPreparationError extends Error {}

/** 系统已报告打印任务被取消。 */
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

/** 创建持久任务队列并恢复上次未完成的任务。 */
export function createJobQueue(
  repository: JobRepository,
  executor: PrintExecutor,
  options: {
    limits?: Partial<PrintLimits>
    onChange?: () => void
    onError?: (error: unknown) => void
  } = {},
) {
  const limits = resolvePrintLimits(options.limits)
  const onError = options.onError ?? console.error
  const jobs = repository.load()
  let running = false
  let stopped = false
  let active: Promise<void> | undefined

  function publishChange(): void {
    try {
      options.onChange?.()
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
  ): void {
    const previous = structuredClone(stored.job)
    Object.assign(stored.job, patch, {
      sequence: stored.job.sequence + 1,
      updatedAt: Date.now(),
    })
    try {
      repository.save(stored)
    } catch (error) {
      stored.job = previous
      throw error
    }
    publishChange()
  }

  function snapshot(stored: StoredJob): PrintJob {
    return structuredClone(stored.job)
  }

  function list(owner?: string): PrintJob[] {
    return jobs
      .filter((entry) => owner === undefined || entry.owner === owner)
      .map(snapshot)
      .reverse()
  }

  function get(owner: string, id: string): null | PrintJob {
    const stored = jobs.find(
      (entry) => entry.owner === owner && entry.job.id === id,
    )
    return stored ? snapshot(stored) : null
  }

  function remove(id: string): boolean {
    const index = jobs.findIndex((entry) => entry.job.id === id)
    const stored = jobs[index]
    if (
      !stored ||
      !['canceled', 'failed', 'submitted', 'unknown'].includes(
        stored.job.status,
      )
    ) {
      return false
    }
    jobs.splice(index, 1)
    try {
      repository.remove(id)
    } catch (error) {
      jobs.splice(index, 0, stored)
      throw error
    }
    publishChange()
    return true
  }

  /** 以持久化使用的 JSON 表示校验、去重并入队。 */
  function submit(owner: string, value: unknown): PrintJob {
    if (stopped) {
      throw new Error('Print queue is stopped')
    }
    const request = parsePrintRequest(value)
    const existing = jobs.find((entry) => {
      return (
        entry.owner === owner &&
        entry.request.idempotencyKey === request.idempotencyKey
      )
    })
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
    if (existing) {
      if (
        stringify(parsePrintRequest(existing.request)) !== stringify(normalized)
      ) {
        throw new PrintQueueError(
          'conflict',
          'Idempotency key already belongs to a different request',
        )
      }
      return snapshot(existing)
    }
    const now = Date.now()
    const stored: StoredJob = {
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
    }
    if (jobs.length >= limits.maxJobs) {
      throw new PrintQueueError('full', 'Print queue is full')
    }
    jobs.push(stored)
    try {
      repository.save(stored)
    } catch (error) {
      jobs.pop()
      throw error
    }
    publishChange()
    wake()
    return snapshot(stored)
  }

  async function processQueue(): Promise<void> {
    if (running || stopped) {
      return
    }
    running = true
    try {
      while (!stopped) {
        const stored = jobs.find((entry) => entry.job.status === 'queued')
        if (!stored) {
          break
        }
        try {
          update(stored, { status: 'rendering' })
          const printers = await executor.listPrinters()
          if (
            !printers.some(
              (printer) => printer.name === stored.request.printerName,
            )
          ) {
            throw new Error('Selected printer is unavailable')
          }
          const prepared = await executor.prepare(stored.request)
          if (prepared.warnings.length > 0) {
            update(stored, { warnings: prepared.warnings })
            throw new Error('Rendering produced warnings; printing was stopped')
          }
          update(stored, { status: 'submitting' })
          await executor.submit(prepared.content, stored.request)
          update(stored, { status: 'submitted' })
        } catch (error) {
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
        }
      }
    } finally {
      running = false
    }
  }

  for (const stored of jobs) {
    if (stored.job.status === 'rendering') {
      update(stored, { status: 'queued' })
    } else if (stored.job.status === 'submitting') {
      update(stored, {
        error: 'Client stopped while submitting to the system queue',
        status: 'unknown',
      })
    }
  }
  queueMicrotask(wake)

  return {
    get,
    get limits() {
      return { ...limits }
    },
    list,
    remove,
    async stop() {
      stopped = true
      await active
    },
    submit,
  }
}
