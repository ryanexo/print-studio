import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'

import type {
  JobReceipt,
  JobRepository,
  PrintExecutor,
  StoredJob,
} from '../main/core/queue'
import type { PrintRequest } from '../shared/contracts'

import { createJobQueue, PrintCanceledError } from '../main/core/queue'
import { openJobRepository } from '../main/infrastructure/storage/jobs'

function request(): PrintRequest {
  return {
    copies: 1,
    document: { pages: [{ height: 297, width: 210 }] },
    idempotencyKey: 'order-1',
    input: {},
    printerName: 'printer',
  }
}

function repository(initial: StoredJob[] = []): JobRepository {
  let saved = structuredClone(initial)
  const removed: JobReceipt[] = []
  return {
    findRemoved(owner, key) {
      const receipt = removed.find(
        (entry) => entry.owner === owner && entry.idempotencyKey === key,
      )
      return structuredClone(receipt)
    },
    load() {
      return structuredClone(saved)
    },
    remove(receipt) {
      removed.push(structuredClone(receipt))
      saved = saved.filter((entry) => entry.job.id !== receipt.job.id)
    },
    save(job) {
      const index = saved.findIndex((entry) => entry.job.id === job.job.id)
      if (index < 0) {
        saved.push(structuredClone(job))
      } else {
        saved[index] = structuredClone(job)
      }
    },
  }
}

function executor(): PrintExecutor {
  return {
    async listPrinters() {
      return [
        {
          description: '',
          displayName: 'Printer',
          isDefault: true,
          name: 'printer',
        },
      ]
    },
    async prepare() {
      return { content: '<html></html>', warnings: [] }
    },
    async preview() {
      return undefined
    },
    async submit() {
      return undefined
    },
  }
}

describe('print job queue', () => {
  it('waits for explicit preview confirmation by default and bypasses it only for silent jobs', async () => {
    const execute = executor()
    let confirm = () => {}
    execute.preview = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          confirm = resolve
        }),
    )
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const first = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('previewing'),
    )
    expect(execute.submit).not.toHaveBeenCalled()
    confirm()
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitted'),
    )
    const second = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'silent',
      options: { mode: 'silent' },
    })
    await vi.waitFor(() =>
      expect(queue.get('desktop', second.id)?.status).toBe('submitted'),
    )
    expect(execute.preview).toHaveBeenCalledOnce()
    expect(execute.submit).toHaveBeenCalledTimes(2)
    await queue.stop()
  })

  it('submits workspace-reviewed output without rerendering or opening a second preview', async () => {
    const execute = executor()
    execute.prepare = vi.fn(execute.prepare)
    execute.preview = vi.fn(execute.preview)
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const prepared = { content: 'reviewed PDF', pages: 1, warnings: [] }
    const reviewed = { ...request(), options: { mode: 'preview' as const } }
    const job = queue.submitReviewed('desktop', reviewed, prepared)
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(execute.prepare).not.toHaveBeenCalled()
    expect(execute.preview).not.toHaveBeenCalled()
    expect(execute.submit).toHaveBeenCalledWith(prepared, reviewed)
    expect(queue.listDesktop()[0]?.options?.mode).toBe('preview')
    await queue.stop()
  })

  it('cancels the active preview and never submits its output', async () => {
    const execute = executor()
    execute.preview = vi.fn(
      (_prepared, _request, signal) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new PrintCanceledError()),
            { once: true },
          )
        }),
    )
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('previewing'),
    )
    queue.cancel('desktop', job.id)
    expect(queue.get('desktop', job.id)?.status).toBe('canceled')
    await queue.stop()
    expect(execute.submit).not.toHaveBeenCalled()
  })

  it('publishes job changes only after their repository write succeeds', async () => {
    const memory = repository()
    const onChange = vi.fn(() => {
      expect(memory.load()).toHaveLength(1)
    })
    const queue = createJobQueue(memory, executor(), { onChange })
    queue.submit('desktop', request())
    expect(onChange).toHaveBeenCalled()
    await queue.stop()

    const failed = createJobQueue(
      {
        findRemoved: () => undefined,
        load: () => [],
        remove() {},
        save: () => {
          throw new Error('storage failed')
        },
      },
      executor(),
      { onChange },
    )
    onChange.mockClear()
    expect(() => failed.submit('desktop', request())).toThrow('storage failed')
    expect(onChange).not.toHaveBeenCalled()
    await failed.stop()
  })

  it('deduplicates requests for each owner and never exposes their contents', async () => {
    const execute = executor()
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const first = queue.submit('web:a', request())
    expect(validate(first.id) && version(first.id) === 7).toBe(true)
    const repeated = queue.submit('web:a', request())
    expect(repeated.id).toBe(first.id)
    expect(queue.get('web:b', first.id)).toBeNull()
    expect(JSON.stringify(first)).not.toContain('document')
    expect(() => queue.submit('web:a', { ...request(), copies: 2 })).toThrow()
    await vi.waitFor(() =>
      expect(queue.get('web:a', first.id)?.status).toBe('submitted'),
    )
    expect(execute.submit).toHaveBeenCalledTimes(1)
    await queue.stop()
  })

  it('compares JSON objects independently of key order across restarts', async () => {
    const memory = repository()
    const firstQueue = createJobQueue(memory, executor())
    const original = {
      ...request(),
      input: { first: 1, nested: { alpha: 2, beta: 3 } },
    }
    const first = firstQueue.submit('web:a', original)
    await firstQueue.stop()
    const restored = createJobQueue(memory, executor())
    const reordered = {
      ...request(),
      input: Object.fromEntries([
        [
          'nested',
          Object.fromEntries([
            ['beta', 3],
            ['alpha', 2],
          ]),
        ],
        ['first', 1],
      ]),
    }
    expect(restored.submit('web:a', reordered).id).toBe(first.id)
    expect(() =>
      restored.submit('web:a', {
        ...reordered,
        input: Object.fromEntries([
          [
            'nested',
            Object.fromEntries([
              ['beta', 4],
              ['alpha', 2],
            ]),
          ],
          ['first', 1],
        ]),
      }),
    ).toThrow('Idempotency key already belongs to a different request')
    await restored.stop()
  })

  it('executes and deduplicates the same JSON data it persists', async () => {
    const memory = repository()
    const execute = executor()
    execute.prepare = vi.fn(execute.prepare)
    const queue = createJobQueue(memory, execute)
    const data = {
      ...request(),
      input: { date: new Date('2026-01-01T00:00:00Z'), omitted: undefined },
    }
    const job = queue.submit('desktop', data)
    const normalized = {
      ...request(),
      input: { date: '2026-01-01T00:00:00.000Z' },
    }
    expect(queue.submit('desktop', normalized).id).toBe(job.id)
    await vi.waitFor(() =>
      expect(execute.prepare).toHaveBeenCalledWith(normalized),
    )
    expect(memory.load()[0]?.request).toEqual(normalized)
    expect(() =>
      queue.submit('desktop', { ...data, input: { amount: 1n } }),
    ).toThrow('Print request must be JSON serializable')
    await queue.stop()
  })

  it('enforces configurable queue and request limits', async () => {
    const queue = createJobQueue(repository(), executor(), {
      limits: { maxCopies: 2, maxJobs: 1, maxPages: 1 },
    })
    expect(queue.limits).toMatchObject({
      maxCopies: 2,
      maxJobs: 1,
      maxPages: 1,
    })
    expect(() => queue.submit('desktop', { ...request(), copies: 3 })).toThrow()
    expect(() =>
      queue.submit('desktop', {
        ...request(),
        document: { pages: [{}, {}] },
      }),
    ).toThrow()
    const first = queue.submit('desktop', request())
    expect(queue.submit('desktop', request()).id).toBe(first.id)
    expect(() =>
      queue.submit('desktop', { ...request(), idempotencyKey: 'order-2' }),
    ).toThrow('Print queue is full')
    await queue.stop()
    expect(() => queue.submit('desktop', request())).toThrow(
      'Print queue is stopped',
    )
    expect(() =>
      createJobQueue(repository(), executor(), { limits: { maxJobs: 0 } }),
    ).toThrow()
  })

  it('retrieves an existing job when its request exceeds newer limits', async () => {
    const memory = repository()
    const firstQueue = createJobQueue(memory, executor(), {
      limits: { maxCopies: 3 },
    })
    const data = { ...request(), copies: 3 }
    const first = firstQueue.submit('desktop', data)
    await firstQueue.stop()
    const restored = createJobQueue(memory, executor(), {
      limits: { maxCopies: 1, maxJobBytes: 1 },
    })
    expect(restored.submit('desktop', data).id).toBe(first.id)
    expect(() =>
      restored.submit('desktop', { ...request(), idempotencyKey: 'new-job' }),
    ).toThrow('Print request is too large')
    await restored.stop()
  })

  it('stops before printing when the renderer reports a warning', async () => {
    const execute = executor()
    execute.prepare = async () => {
      return { content: '', warnings: ['Missing image'] }
    }
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('failed'),
    )
    expect(queue.get('desktop', job.id)?.warnings).toEqual(['Missing image'])
    expect(execute.submit).not.toHaveBeenCalled()
    await queue.stop()
  })

  it('records an explicit system cancellation and preserves uncertain failures', async () => {
    const execute = executor()
    execute.submit = vi
      .fn()
      .mockRejectedValueOnce(new PrintCanceledError('Print job canceled'))
      .mockRejectedValueOnce(new Error('System print request timed out'))
    const queue = createJobQueue(repository(), execute)
    const canceled = queue.submit('desktop', request())
    const uncertain = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'order-2',
    })
    await vi.waitFor(() => {
      expect(queue.get('desktop', canceled.id)?.status).toBe('canceled')
      expect(queue.get('desktop', uncertain.id)?.status).toBe('unknown')
    })
    expect(queue.remove(canceled.id)).toBe(true)
    await queue.stop()
  })

  it('preserves uncertain results even when an executor error mentions cancellation', async () => {
    const memory = repository()
    const execute = executor()
    execute.submit = vi.fn().mockRejectedValue(new Error('Print job canceled'))
    const queue = createJobQueue(memory, execute)
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('unknown'),
    )
    await queue.stop()

    const restored = createJobQueue(memory, executor())
    expect(restored.get('desktop', job.id)).toMatchObject({
      error: 'Print job canceled',
      status: 'unknown',
    })
    expect(memory.load()[0]?.job.status).toBe('unknown')
    await restored.stop()
  })

  it('preserves an interrupted submission as unknown instead of reprinting', async () => {
    const memory = repository()
    const execute = executor()
    let release: (() => void) | undefined
    execute.submit = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    const queue = createJobQueue(memory, execute)
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitting'),
    )
    const afterCrash = memory.load()
    release?.()
    await queue.stop()

    const recoveredExecutor = executor()
    recoveredExecutor.submit = vi.fn(recoveredExecutor.submit)
    const recovered = createJobQueue(repository(afterCrash), recoveredExecutor)
    expect(recovered.get('desktop', job.id)?.status).toBe('unknown')
    await recovered.stop()
    expect(recoveredExecutor.submit).not.toHaveBeenCalled()
  })

  it('fails a removed printer safely and allows a later retry to another printer', async () => {
    const execute = executor()
    let available = 'printer'
    execute.listPrinters = vi.fn(async () =>
      available
        ? [
            {
              description: '',
              displayName: 'Printer',
              isDefault: true,
              name: available,
            },
          ]
        : [],
    )
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const first = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitted'),
    )

    available = ''
    expect(queue.actDesktop('desktop', first.id, 'reprint')).toBe(true)
    await vi.waitFor(() =>
      expect(
        queue.listDesktop().find((job) => job.previousJobId === first.id)
          ?.status,
      ).toBe('failed'),
    )
    const failed = queue
      .listDesktop()
      .find((job) => job.previousJobId === first.id)
    expect(failed).toMatchObject({
      error: 'Selected printer is unavailable',
      printerName: 'printer',
    })
    if (!failed) {
      throw new Error('Failed reprint was not recorded')
    }
    expect(execute.submit).toHaveBeenCalledTimes(1)

    available = 'replacement'
    expect(
      queue.actDesktop('desktop', failed.id, 'retry', {
        printerName: 'replacement',
      }),
    ).toBe(true)
    await vi.waitFor(() =>
      expect(
        queue.listDesktop().find((job) => job.previousJobId === failed?.id)
          ?.status,
      ).toBe('submitted'),
    )
    expect(
      queue.listDesktop().find((job) => job.previousJobId === failed.id)
        ?.printerName,
    ).toBe('replacement')
    expect(execute.submit).toHaveBeenCalledTimes(2)
    await queue.stop()
  })

  it('returns without waiting past the stop grace', async () => {
    const memory = repository()
    const execute = executor()
    let release: (() => void) | undefined
    execute.submit = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    const queue = createJobQueue(memory, execute)
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitting'),
    )
    const startedAt = Date.now()
    await queue.stop(20)
    expect(Date.now() - startedAt).toBeLessThan(5000)

    // 宽限超时被中断的提交在下次启动时恢复为 unknown。
    const recovered = createJobQueue(memory, executor())
    expect(recovered.get('desktop', job.id)).toMatchObject({
      status: 'unknown',
    })
    release?.()
    await Promise.resolve()
    expect(memory.load()[0]?.job.status).toBe('unknown')
    await recovered.stop()
  })

  it('evicts the oldest terminal jobs to keep accepting submissions', async () => {
    const memory = repository()
    const queue = createJobQueue(memory, executor(), {
      limits: { maxJobs: 2 },
    })
    const first = queue.submit('desktop', request())
    const second = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'order-2',
    })
    await vi.waitFor(() => {
      expect(queue.get('desktop', first.id)?.status).toBe('submitted')
      expect(queue.get('desktop', second.id)?.status).toBe('submitted')
    })
    const third = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'order-3',
    })
    await vi.waitFor(() =>
      expect(queue.get('desktop', third.id)?.status).toBe('submitted'),
    )
    const remaining = queue.list('desktop').map((entry) => entry.id)
    expect(remaining).toHaveLength(2)
    expect(remaining).not.toContain(first.id)
    expect(memory.load()).toHaveLength(2)
    await queue.stop()
  })

  it('rejects submissions when every queued job is still active', async () => {
    const execute = executor()
    let release: (() => void) | undefined
    execute.submit = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    const queue = createJobQueue(repository(), execute, {
      limits: { maxJobs: 2 },
    })
    const first = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitting'),
    )
    queue.submit('desktop', { ...request(), idempotencyKey: 'order-2' })
    expect(() =>
      queue.submit('desktop', { ...request(), idempotencyKey: 'order-3' }),
    ).toThrow('Print queue is full')
    release?.()
    await queue.stop()
  })

  it('prunes expired terminal content at startup and keeps deduplicating', async () => {
    const memory = repository()
    const clock = vi.spyOn(Date, 'now')
    const startedAt = Date.now()
    clock.mockReturnValue(startedAt)
    try {
      const firstQueue = createJobQueue(memory, executor(), {
        retention: { terminalTtlMs: 50 },
      })
      const job = firstQueue.submit('desktop', request())
      await vi.waitFor(() =>
        expect(firstQueue.get('desktop', job.id)?.status).toBe('submitted'),
      )
      await firstQueue.stop()

      clock.mockReturnValue(startedAt + 50)
      const restored = createJobQueue(memory, executor(), {
        retention: { terminalTtlMs: 50 },
      })
      const stored = memory.load()
      expect(stored).toHaveLength(1)
      expect(stored[0]?.request).toBeUndefined()
      expect(stored[0]?.idempotencyKey).toBe('order-1')
      expect(restored.get('desktop', job.id)).toMatchObject({
        status: 'submitted',
      })
      // 同一去重键在内容剥离后仍返回已处理的快照，不会二次打印。
      expect(restored.submit('desktop', request()).id).toBe(job.id)
      await restored.stop()
    } finally {
      clock.mockRestore()
    }
  })

  it('prunes idle content without losing idempotency or conflicting request checks', async () => {
    vi.useFakeTimers()
    const memory = repository()
    const queue = createJobQueue(memory, executor(), {
      retention: { terminalTtlMs: 100 },
    })
    try {
      const job = queue.submit('desktop', request())
      await vi.advanceTimersByTimeAsync(0)
      expect(memory.load()[0]?.request).toEqual(request())
      await vi.advanceTimersByTimeAsync(100)
      expect(memory.load()[0]?.request).toBeUndefined()
      expect(queue.submit('desktop', request())).toMatchObject({
        id: job.id,
        status: 'submitted',
      })
      expect(() =>
        queue.submit('desktop', { ...request(), copies: 2 }),
      ).toThrow('Idempotency key already belongs to a different request')
    } finally {
      await queue.stop(0)
      vi.useRealTimers()
    }
  })

  it('keeps removed snapshots in SQLite across restart and loads older task records', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'print-jobs-'))
    const path = join(directory, 'jobs.sqlite')
    const legacy = new DatabaseSync(path)
    const job = {
      createdAt: 1,
      id: 'legacy-job',
      printerName: 'printer',
      sequence: 4,
      source: 'web:a',
      status: 'submitted' as const,
      updatedAt: 2,
      warnings: [],
    }
    legacy.exec(
      'CREATE TABLE print_jobs (id TEXT PRIMARY KEY, value TEXT NOT NULL)',
    )
    legacy
      .prepare('INSERT INTO print_jobs VALUES (?, ?)')
      .run(job.id, JSON.stringify({ job, owner: 'web:a', request: request() }))
    legacy.close()
    let storage = openJobRepository(path)
    const execute = executor()
    execute.submit = vi.fn(execute.submit)
    let queue = createJobQueue(storage, execute, {
      retention: { maxTerminalJobs: 1 },
    })
    try {
      expect(queue.listDesktop()).toEqual([
        expect.objectContaining({
          canReprint: false,
          copies: 1,
          format: 'template',
          id: job.id,
          pages: 1,
        }),
      ])
      expect(storage.load()[0]?.request).toBeUndefined()
      expect(queue.submit('web:a', request()).id).toBe(job.id)
      const nextRequest = { ...request(), idempotencyKey: 'order-2' }
      const nextJob = queue.submit('web:a', nextRequest)
      await vi.waitFor(() =>
        expect(queue.get('web:a', nextJob.id)?.status).toBe('submitted'),
      )
      expect(queue.get('web:a', job.id)).toBeNull()
      expect(queue.remove(nextJob.id)).toBe(true)
      await queue.stop()
      storage.close()
      storage = openJobRepository(path)
      queue = createJobQueue(storage, execute)
      expect(queue.list('web:a')).toEqual([])
      expect(queue.submit('web:a', request())).toEqual(job)
      expect(queue.submit('web:a', nextRequest)).toMatchObject({
        id: nextJob.id,
        status: 'submitted',
      })
      expect(
        storage.findRemoved('web:a', request().idempotencyKey),
      ).not.toHaveProperty('request')
      expect(() =>
        queue.submit('web:a', { ...nextRequest, copies: 2 }),
      ).toThrow('Idempotency key already belongs to a different request')
      const newJob = queue.submit('web:b', request())
      expect(newJob.id).not.toBe(job.id)
      await vi.waitFor(() =>
        expect(queue.get('web:b', newJob.id)?.status).toBe('submitted'),
      )
      await queue.stop()
      expect(execute.submit).toHaveBeenCalledTimes(2)
    } finally {
      await queue.stop(0)
      storage.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('enforces the terminal record cap as jobs complete', async () => {
    const memory = repository()
    const firstQueue = createJobQueue(memory, executor(), {
      retention: { maxTerminalJobs: 1 },
    })
    const first = firstQueue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(firstQueue.get('desktop', first.id)?.status).toBe('submitted'),
    )
    const second = firstQueue.submit('desktop', {
      ...request(),
      idempotencyKey: 'order-2',
    })
    await vi.waitFor(() =>
      expect(firstQueue.get('desktop', second.id)?.status).toBe('submitted'),
    )
    // 终态记录达到上限后淘汰最老记录，仅保留最新一条。
    expect(firstQueue.get('desktop', first.id)).toBeNull()
    expect(memory.load()).toHaveLength(1)
    expect(memory.load()[0]?.job.id).toBe(second.id)
    await firstQueue.stop()

    expect(() =>
      createJobQueue(repository(), executor(), {
        retention: { maxTerminalJobs: 0 },
      }),
    ).toThrow()
    expect(() =>
      createJobQueue(repository(), executor(), {
        retention: { terminalTtlMs: -1 },
      }),
    ).toThrow()
  })

  it('continues printing with recorded warnings when the policy allows them', async () => {
    const execute = executor()
    execute.prepare = async () => {
      return { content: '<html></html>', warnings: ['Font substituted'] }
    }
    execute.submit = vi.fn(execute.submit)
    let policy: 'allow' | 'block' = 'block'
    const queue = createJobQueue(repository(), execute, {
      warningPolicy: () => policy,
    })
    policy = 'allow'
    const job = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(queue.get('desktop', job.id)?.warnings).toEqual(['Font substituted'])
    expect(execute.submit).toHaveBeenCalledTimes(1)
    await queue.stop()
  })

  it('cancels queued jobs and rejects late cancellations', async () => {
    const execute = executor()
    let release: (() => void) | undefined
    execute.submit = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    const queue = createJobQueue(repository(), execute)
    const first = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitting'),
    )
    const second = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'order-2',
    })
    // 已进入系统提交阶段的任务无法取消；他人的任务不可见。
    expect(() => queue.cancel('desktop', first.id)).toThrow(
      'Job is no longer cancellable',
    )
    expect(queue.cancel('other', second.id)).toBeNull()
    expect(queue.cancel('desktop', second.id)).toMatchObject({
      status: 'canceled',
    })
    release?.()
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitted'),
    )
    expect(queue.listJobs('desktop', { status: 'canceled' })).toEqual([
      expect.objectContaining({ id: second.id }),
    ])
    expect(queue.listJobs('desktop', { limit: 1 })).toHaveLength(1)
    expect(queue.listJobs('other')).toEqual([])
    await queue.stop()
  })

  it.each(['warnings', 'failure', 'restart'])(
    'honors rendering cancellation despite %s',
    async (outcome) => {
      const execute = executor()
      let release: (() => void) | undefined
      let fail: (() => void) | undefined
      execute.prepare = () =>
        new Promise<{ content: string; warnings: string[] }>(
          (resolve, reject) => {
            release = () =>
              resolve({
                content: '<html></html>',
                warnings: ['Font substituted'],
              })
            fail = () => reject(new Error('Renderer failed'))
          },
        )
      execute.submit = vi.fn(execute.submit)
      const memory = repository()
      let queue = createJobQueue(memory, execute)
      const job = queue.submit('desktop', request())
      await vi.waitFor(() =>
        expect(queue.get('desktop', job.id)?.status).toBe('rendering'),
      )
      expect(queue.cancel('desktop', job.id)).toMatchObject({
        status: 'rendering',
      })
      if (outcome === 'restart') {
        await queue.stop(0)
        queue = createJobQueue(memory, execute)
        release?.()
      } else if (outcome === 'failure') {
        fail?.()
      } else {
        release?.()
      }
      await vi.waitFor(() =>
        expect(queue.get('desktop', job.id)?.status).toBe('canceled'),
      )
      expect(execute.submit).not.toHaveBeenCalled()
      await queue.stop()
    },
  )
})
