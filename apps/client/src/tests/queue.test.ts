import { describe, expect, it, vi } from 'vitest'

import type {
  JobRepository,
  PrintExecutor,
  StoredJob,
} from '../main/core/queue'
import type { PrintRequest } from '../shared/contracts'

import { createJobQueue } from '../main/core/queue'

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
      return [{ description: '', displayName: 'Printer', name: 'printer' }]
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
  it('deduplicates requests for each owner and never exposes their contents', async () => {
    const execute = executor()
    execute.submit = vi.fn(execute.submit)
    const queue = createJobQueue(repository(), execute)
    const first = queue.submit('web:a', request())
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
