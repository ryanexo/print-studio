import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'

import type {
  JobRepository,
  PrintExecutor,
  StoredJob,
} from '../main/core/queue'
import type { PrintRequest } from '../shared/contracts'

import { createJobQueue, PrintCanceledError } from '../main/core/queue'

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
  return {
    load() {
      return structuredClone(saved)
    },
    remove(id) {
      saved = saved.filter((entry) => entry.job.id !== id)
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
    async submit() {
      return undefined
    },
  }
}

describe('print job queue', () => {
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
    let saved: StoredJob[] = []
    const memory: JobRepository = {
      load: () => structuredClone(saved),
      remove(id) {
        saved = saved.filter((entry) => entry.job.id !== id)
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
    const afterCrash = structuredClone(saved)
    release?.()
    await queue.stop()

    const recoveredExecutor = executor()
    recoveredExecutor.submit = vi.fn(recoveredExecutor.submit)
    const recovered = createJobQueue(repository(afterCrash), recoveredExecutor)
    expect(recovered.get('desktop', job.id)?.status).toBe('unknown')
    await recovered.stop()
    expect(recoveredExecutor.submit).not.toHaveBeenCalled()
  })
})
