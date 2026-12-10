import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'

import type { JobStore, PrintExecutor } from '../main/core/queue'
import type { PrintRequest } from '../shared/contracts'

import { createJobQueue, PrintCanceledError } from '../main/core/queue'
import { createTestJobStore } from './support/job-store'

function request(): PrintRequest {
  return {
    copies: 1,
    document: { pages: [{ height: 297, width: 210 }] },
    idempotencyKey: 'order-1',
    input: {},
    printerName: 'printer',
  }
}

/** 每个用例使用独立的真实 SQLite 存储。 */
function repository(): JobStore {
  return createTestJobStore()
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
  it(
    'accepts 500 live jobs, rejects job 501, and returns existing receipts while full',
    { timeout: 20_000 },
    async () => {
      const execute = executor()
      let confirm = () => {}
      const preview = new Promise<void>((resolve) => {
        confirm = resolve
      })
      execute.preview = () => preview
      const queue = createJobQueue(repository(), execute)
      try {
        const first = queue.submit('desktop', request())
        for (let index = 1; index < 500; index++) {
          queue.submit('desktop', {
            ...request(),
            idempotencyKey: `job-${index}`,
          })
        }
        expect(queue.list()).toHaveLength(500)
        expect(() =>
          queue.submit('desktop', { ...request(), idempotencyKey: 'overflow' }),
        ).toThrow(expect.objectContaining({ reason: 'full' }))
        expect(queue.submit('desktop', request()).id).toBe(first.id)
      } finally {
        const stopped = queue.stop()
        confirm()
        await stopped
      }
    },
  )

  it('continues processing after an unreadable snapshot', async () => {
    const store = repository()
    vi.spyOn(store, 'loadRequest').mockImplementationOnce(() => {
      throw new Error('Snapshot read failed')
    })
    const queue = createJobQueue(store, executor())
    const first = queue.submit('desktop', request())
    const second = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'next',
    })
    await vi.waitFor(() =>
      expect(queue.get('desktop', second.id)?.status).toBe('submitted'),
    )
    expect(queue.get('desktop', first.id)).toMatchObject({
      error: 'Snapshot read failed',
      status: 'failed',
    })
    await queue.stop()
  })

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

  it('persists reviewed settings while preserving the original web submission identity', async () => {
    const store = repository()
    const execute = executor()
    const printers = await execute.listPrinters()
    const originalPrinter = printers[0]
    if (!originalPrinter) {
      throw new Error('Printer missing')
    }
    execute.listPrinters = vi.fn(async () => [
      originalPrinter,
      { ...originalPrinter, name: 'other' },
    ])
    const prepared = {
      content: '<html>reviewed</html>',
      format: 'html' as const,
      pages: 2,
      warnings: [],
    }
    execute.preview = vi.fn(async (_prepared, submitted) => {
      const result = {
        prepared,
        request: {
          ...submitted,
          copies: 3,
          options: { grayscale: true },
          printerName: 'other',
        },
      }
      return result
    })
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(store, execute)
    const job = queue.submit('web:source', request(), undefined, 'web:original')
    await vi.waitFor(() =>
      expect(queue.get('web:source', job.id)?.status).toBe('submitted'),
    )
    expect(execute.submit).toHaveBeenCalledWith(
      prepared,
      expect.objectContaining({ copies: 3, printerName: 'other' }),
    )
    expect(store.loadRequest(job.id)).toMatchObject({
      copies: 3,
      options: { grayscale: true },
      printerName: 'other',
    })
    expect(
      queue.getSubmission('web:source', 'order-1', 'web:original')?.id,
    ).toBe(job.id)
    expect(store.listAttempts(job.id)[0]).toMatchObject({
      copies: 3,
      pages: 2,
      printerName: 'other',
    })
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
        ...repository(),
        create: () => {
          throw new Error('storage failed')
        },
      },
      executor(),
      { onChange },
    )
    onChange.mockClear()
    expect(() => failed.submit('desktop', request())).toThrow('storage failed')
    expect(onChange).not.toHaveBeenCalled()
    expect(failed.list()).toEqual([])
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
    expect(memory.loadRequest(job.id)).toEqual(normalized)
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

  it('uses the latest page limit for new submissions without invalidating receipts', async () => {
    let maxPages = 2
    const queue = createJobQueue(repository(), executor(), {
      readMaxPages: () => maxPages,
    })
    const data = { ...request(), document: { pages: [{}, {}] } }
    const first = queue.submit('desktop', data)

    maxPages = 1
    expect(queue.limits.maxPages).toBe(1)
    expect(queue.submit('desktop', data).id).toBe(first.id)
    expect(() =>
      queue.submit('desktop', { ...data, idempotencyKey: 'new' }),
    ).toThrow('Template has 2 pages; the limit is 1')
    await queue.stop()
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
    // 模拟进程在提交中退出：放弃在途结果后从同一数据库恢复。
    await queue.stop(0)

    const recoveredExecutor = executor()
    recoveredExecutor.submit = vi.fn(recoveredExecutor.submit)
    const recovered = createJobQueue(memory, recoveredExecutor)
    release?.()
    expect(recovered.get('desktop', job.id)?.status).toBe('unknown')
    await recovered.stop()
    expect(recoveredExecutor.submit).not.toHaveBeenCalled()
    expect(memory.listAttempts(job.id)).toEqual([
      expect.objectContaining({ attemptNumber: 1, status: 'unknown' }),
    ])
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
    expect(queue.reprint('desktop', first.id, 'retry')).toBeNull()
    expect(queue.reprint('desktop', first.id, 'reprint')).not.toBeNull()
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
      queue.reprint('desktop', failed.id, 'retry', {
        printerName: 'replacement',
      }),
    ).toMatchObject({ printerName: 'replacement' })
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
      expect(stored[0]?.hasContent).toBe(false)
      expect(memory.loadRequest(job.id)).toBeNull()
      expect(stored[0]?.idempotencyKey).toBe('order-1')
      expect(restored.listDesktop()[0]?.canReprint).toBe(false)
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
      expect(memory.loadRequest(job.id)).toEqual(request())
      await vi.advanceTimersByTimeAsync(100)
      expect(memory.loadRequest(job.id)).toBeNull()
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

  it('expires terminal history on time and clears only the requested terminal range', async () => {
    vi.useFakeTimers()
    const store = repository()
    const queue = createJobQueue(store, executor(), { historyTtlMs: () => 100 })
    try {
      const first = queue.submit('desktop', {
        ...request(),
        idempotencyKey: 'first',
      })
      await vi.advanceTimersByTimeAsync(50)
      const second = queue.submit('desktop', {
        ...request(),
        idempotencyKey: 'second',
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(queue.clearHistory(Date.now() - 1, Date.now())).toBe(1)
      expect(queue.get('desktop', second.id)).toBeNull()
      const pending = queue.submit('desktop', {
        ...request(),
        idempotencyKey: 'pending',
      })
      expect(queue.hasUnfinishedJobs()).toBe(true)
      expect(queue.clearHistory(Date.now(), Infinity)).toBe(0)
      expect(queue.listDesktop().some(({ id }) => id === pending.id)).toBe(true)
      await vi.advanceTimersByTimeAsync(50)
      expect(queue.listDesktop().map(({ id }) => id)).not.toContain(first.id)
      expect(store.loadRequest(first.id)).toBeNull()
    } finally {
      await queue.stop(0)
      vi.useRealTimers()
    }
  })

  it('records attempts, events and metadata that survive a restart', async () => {
    const store = repository()
    const execute = executor()
    execute.toArtifact = (prepared) => Buffer.from(prepared.content)
    const queue = createJobQueue(store, execute)
    const job = queue.submit('desktop', {
      ...request(),
      options: { mode: 'silent' },
    })
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    await queue.stop()

    const restored = createJobQueue(store, executor())
    const detail = restored.getDesktopDetail(job.id)
    expect(detail?.job).toMatchObject({
      canReprint: true,
      copies: 1,
      format: 'template',
      id: job.id,
      pages: 1,
      status: 'submitted',
    })
    expect(detail?.job.startedAt).toBeGreaterThanOrEqual(job.createdAt)
    expect(detail?.attempts).toEqual([
      expect.objectContaining({
        attemptNumber: 1,
        copies: 1,
        hasArtifact: true,
        printerName: 'printer',
        status: 'submitted',
      }),
    ])
    expect(detail?.attempts[0]?.durationMs).toBeGreaterThanOrEqual(0)
    expect(detail?.events.map((event) => event.eventType)).toEqual([
      'queued',
      'rendering',
      'submitting',
      'submitted',
    ])
    expect(detail?.events[0]).toMatchObject({ actor: 'desktop' })
    expect(restored.statistics()).toMatchObject({ submitted: 1, total: 1 })
    await restored.stop()
  })

  it('pauses, resumes and cancels with workspace events', async () => {
    const store = repository()
    const execute = executor()
    let confirm = () => {}
    execute.preview = () =>
      new Promise<void>((resolve) => {
        confirm = resolve
      })
    const queue = createJobQueue(store, execute)
    const blocker = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('previewing'),
    )
    const job = queue.submit('desktop', { ...request(), idempotencyKey: 'b' })
    expect(queue.actDesktop('desktop', job.id, 'pause')).toBe(true)
    expect(queue.actDesktop('desktop', job.id, 'pause')).toBe(false)
    expect(queue.listDesktop()[0]).toMatchObject({ id: job.id, paused: true })
    expect(queue.actDesktop('desktop', job.id, 'resume')).toBe(true)
    expect(queue.actDesktop('desktop', job.id, 'cancel')).toBe(true)
    expect(store.listEvents(job.id).map((event) => event.eventType)).toEqual([
      'queued',
      'paused',
      'resumed',
      'canceled',
    ])
    expect(store.listAttempts(job.id)).toEqual([])
    confirm()
    await queue.stop()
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

  it('edits waiting jobs and records the change as an event', async () => {
    const store = repository()
    const execute = executor()
    let confirm = () => {}
    execute.preview = () =>
      new Promise<void>((resolve) => {
        confirm = resolve
      })
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(store, execute)
    const blocker = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('previewing'),
    )
    const job = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'b',
      options: { mode: 'silent' },
    })

    expect(
      queue.editDesktop('desktop', job.id, {
        copies: 3,
        options: { grayscale: true, mode: 'silent' },
        printerName: 'printer',
      }),
    ).toBe(true)
    expect(
      queue.listDesktop().find((entry) => entry.id === job.id),
    ).toMatchObject({ copies: 3, options: { grayscale: true } })
    expect(store.loadRequest(job.id)).toMatchObject({
      copies: 3,
      options: { grayscale: true, mode: 'silent' },
    })
    expect(store.listEvents(job.id).map((event) => event.eventType)).toEqual([
      'queued',
      'updated',
    ])

    // 参数违规抛出校验异常，状态不允许或内容缺失时拒绝。
    expect(() => queue.editDesktop('desktop', job.id, { copies: 0 })).toThrow()
    expect(() =>
      queue.editDesktop('desktop', job.id, { printerName: '' }),
    ).toThrow()
    expect(queue.editDesktop('desktop', blocker.id, { copies: 2 })).toBe(false)
    expect(queue.editDesktop('desktop', 'missing', { copies: 2 })).toBe(false)

    confirm()
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(execute.submit).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ copies: 3, printerName: 'printer' }),
    )
    await queue.stop()
  })

  it('uses one complete version for rendering and submission when edits race execution', async () => {
    const store = repository()
    const execute = executor()
    const prepared = await execute.prepare(request())
    let allowRendering!: (value: typeof prepared) => void
    let allowPrinting!: () => void
    const rendering = new Promise<typeof prepared>((resolve) => {
      allowRendering = resolve
    })
    const printing = new Promise<void>((resolve) => {
      allowPrinting = resolve
    })
    const original = { ...request(), options: { mode: 'silent' as const } }
    execute.listPrinters = async () => [
      {
        description: '',
        displayName: 'Printer',
        isDefault: true,
        name: 'printer',
      },
      {
        description: '',
        displayName: 'Other',
        isDefault: false,
        name: 'other',
      },
    ]
    execute.prepare = vi.fn(() => rendering)
    execute.submit = vi.fn(() => printing)
    const queue = createJobQueue(store, execute)
    const blocker = queue.submit('desktop', original)
    const target = queue.submit('desktop', {
      ...original,
      idempotencyKey: 'target',
    })
    const changes = {
      copies: 4,
      options: {
        duplex: 'long-edge' as const,
        grayscale: true,
        mode: 'silent' as const,
        orientation: 'landscape' as const,
      },
      printerName: 'other',
    }
    const rejected = {
      copies: 2,
      options: { grayscale: false },
      printerName: 'printer',
    }
    try {
      expect(
        queue.editDesktop('desktop', target.id, {
          ...changes,
          expectedSequence: target.sequence,
        }),
      ).toBe(true)
      expect(
        queue.editDesktop('desktop', target.id, {
          ...rejected,
          expectedSequence: target.sequence,
        }),
      ).toBe(false)
      await vi.waitFor(() => expect(execute.prepare).toHaveBeenCalledTimes(1))
      expect(queue.editDesktop('desktop', blocker.id, changes)).toBe(false)
      allowRendering(prepared)
      await vi.waitFor(() => expect(execute.submit).toHaveBeenCalledTimes(1))
      expect(queue.editDesktop('desktop', blocker.id, changes)).toBe(false)
      expect(execute.submit).toHaveBeenNthCalledWith(1, prepared, original)
      allowPrinting()
      await vi.waitFor(() =>
        expect(queue.get('desktop', target.id)?.status).toBe('submitted'),
      )
      const expected = { ...original, ...changes, idempotencyKey: 'target' }
      expect(execute.prepare).toHaveBeenNthCalledWith(2, expected)
      expect(execute.submit).toHaveBeenNthCalledWith(2, prepared, expected)
      expect(store.listAttempts(target.id)).toMatchObject([
        { copies: 4, printerName: 'other', status: 'submitted' },
      ])
    } finally {
      allowRendering(prepared)
      allowPrinting()
      await queue.stop()
    }
  })

  it('preserves the original submission digest after editing a queued job', async () => {
    const store = repository()
    const queue = createJobQueue(store, executor())
    queue.submit('desktop', request())
    const original = { ...request(), idempotencyKey: 'remote-job' }
    const digest = 'original-submission-digest'
    const job = queue.submit('remote', original, undefined, digest)
    expect(queue.editDesktop('desktop', job.id, { copies: 3 })).toBe(true)

    expect(
      queue.getSubmission('remote', original.idempotencyKey, digest)?.id,
    ).toBe(job.id)
    expect(queue.submit('remote', original, undefined, digest).id).toBe(job.id)
    expect(() =>
      queue.getSubmission('remote', original.idempotencyKey, 'other-digest'),
    ).toThrow()
    expect(store.loadRequest(job.id)?.copies).toBe(3)
    await queue.stop()
  })

  it('invalidates reviewed output so edited jobs rerender with new parameters', async () => {
    const store = repository()
    const execute = executor()
    let confirm = () => {}
    execute.preview = () =>
      new Promise<void>((resolve) => {
        confirm = resolve
      })
    execute.prepare = vi.fn(execute.prepare)
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(store, execute)
    const blocker = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('previewing'),
    )
    const job = queue.submitReviewed(
      'desktop',
      { ...request(), idempotencyKey: 'reviewed' },
      {
        content: 'reviewed PDF',
        pages: 1,
        warnings: [],
      },
    )
    expect(queue.editDesktop('desktop', job.id, { copies: 2 })).toBe(true)
    confirm()
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('submitted'),
    )
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('previewing'),
    )
    confirm()
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    expect(execute.prepare).toHaveBeenCalledTimes(2)
    expect(execute.prepare).toHaveBeenLastCalledWith(
      expect.objectContaining({ copies: 2 }),
    )
    await queue.stop()
  })

  it('reorders waiting jobs and executes them by queue position', async () => {
    const store = repository()
    const execute = executor()
    let confirm = () => {}
    execute.preview = () =>
      new Promise<void>((resolve) => {
        confirm = resolve
      })
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(store, execute)
    const blocker = queue.submit('desktop', request())
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('previewing'),
    )
    const first = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'b',
      options: { mode: 'silent' },
    })
    const second = queue.submit('desktop', {
      ...request(),
      idempotencyKey: 'c',
      options: { mode: 'silent' },
    })
    const positionOf = (id: string) =>
      queue.listDesktop().find((entry) => entry.id === id)?.queuePosition
    expect(positionOf(blocker.id)).toBe(1)
    expect(positionOf(first.id)).toBe(2)
    expect(positionOf(second.id)).toBe(3)

    expect(queue.reorderDesktop(second.id, 'top')).toBe(true)
    expect(positionOf(second.id)).toBe(1)
    expect(positionOf(blocker.id)).toBe(2)
    expect(positionOf(first.id)).toBe(3)
    expect(
      store.load().find((entry) => entry.job.id === second.id),
    ).toMatchObject({ queuePosition: 1 })
    expect(queue.reorderDesktop(second.id, 'up')).toBe(true)
    expect(positionOf(second.id)).toBe(1)
    expect(queue.reorderDesktop(blocker.id, 'top')).toBe(false)

    // 已暂停的任务仍在等待队列中，可以继续调整顺序。
    expect(queue.actDesktop('desktop', first.id, 'pause')).toBe(true)
    expect(queue.reorderDesktop(first.id, 'down')).toBe(true)
    expect(positionOf(first.id)).toBe(3)

    confirm()
    await vi.waitFor(() =>
      expect(queue.get('desktop', blocker.id)?.status).toBe('submitted'),
    )
    await vi.waitFor(() =>
      expect(queue.get('desktop', second.id)?.status).toBe('submitted'),
    )
    expect(positionOf(first.id)).toBe(1)
    expect(queue.getDesktopDetail(first.id)?.job.queuePosition).toBe(1)
    expect(queue.actDesktop('desktop', first.id, 'resume')).toBe(true)
    await vi.waitFor(() =>
      expect(queue.get('desktop', first.id)?.status).toBe('submitted'),
    )
    expect(execute.submit).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({ idempotencyKey: 'c' }),
    )
    expect(execute.submit).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      expect.objectContaining({ idempotencyKey: 'b' }),
    )
    await queue.stop()
  })

  it('exposes artifacts of the latest attempt on workspace summaries', async () => {
    const store = repository()
    const execute = executor()
    execute.toArtifact = (prepared) => Buffer.from(prepared.content)
    const queue = createJobQueue(store, execute)
    const job = queue.submit('desktop', {
      ...request(),
      options: { mode: 'silent' },
    })
    await vi.waitFor(() =>
      expect(queue.get('desktop', job.id)?.status).toBe('submitted'),
    )
    const attempt = store.listAttempts(job.id)[0]
    expect(attempt).toBeDefined()
    expect(
      queue.listDesktop().find((entry) => entry.id === job.id),
    ).toMatchObject({ hasArtifact: true })
    const artifact = queue.getDesktopArtifact(job.id, attempt?.id ?? '')
    expect(artifact?.toString('utf8')).toBe('<html></html>')
    expect(queue.getDesktopArtifact(job.id, 'missing')).toBeNull()
    expect(queue.getDesktopArtifact('missing', attempt?.id ?? '')).toBeNull()
    await queue.stop()
  })
})
