import BetterSqlite3 from 'better-sqlite3'
import { describe, expect, it } from 'vitest'

import type { JobRecord, JobStatus } from '../main/core/job-model'
import type { PrintRequest } from '../shared/contracts'

import { createTestJobStore } from './support/job-store'

const request: PrintRequest = {
  copies: 1,
  document: { pages: [{ height: 297, width: 210 }] },
  idempotencyKey: 'unused',
  input: {},
  printerName: 'printer',
}

/** 本地时间的毫秒时间戳，避免分组结果受运行环境时区影响。 */
function local(year: number, month: number, day: number, hour = 12): number {
  return new Date(year, month - 1, day, hour).getTime()
}

function seed(
  store: ReturnType<typeof createTestJobStore>,
  id: string,
  options: {
    createdAt: number
    durationMs?: number
    printerName?: string
    source?: string
    status: JobStatus
  },
): void {
  const queued: JobRecord = {
    hasContent: true,
    idempotencyKey: id,
    job: {
      createdAt: options.createdAt,
      id,
      printerName: options.printerName ?? 'printer',
      sequence: 1,
      source: options.source ?? 'desktop',
      status: 'queued',
      updatedAt: options.createdAt,
      warnings: [],
    },
    metadata: {},
    owner: options.source ?? 'desktop',
    requestDigest: id,
  }
  store.create(queued, request, { actor: 'desktop', eventType: 'queued' })
  const started = options.createdAt + 10
  store.update(
    {
      ...queued,
      job: { ...queued.job, status: 'rendering', updatedAt: started },
    },
    {
      attempt: {
        copies: 1,
        id: `${id}-attempt`,
        kind: 'start',
        printerName: queued.job.printerName,
      },
    },
  )
  const finished = started + (options.durationMs ?? 0)
  store.update(
    {
      ...queued,
      job: { ...queued.job, status: options.status, updatedAt: finished },
    },
    options.durationMs === undefined
      ? {}
      : {
          attempt: {
            id: `${id}-attempt`,
            kind: 'stage',
            status:
              options.status === 'queued' ? 'interrupted' : options.status,
            warnings: [],
          },
        },
  )
}

describe('job statistics', () => {
  it('counts statuses and averages only finished attempts', () => {
    const store = createTestJobStore()
    seed(store, 'a', {
      createdAt: local(2026, 1, 5),
      durationMs: 1000,
      status: 'submitted',
    })
    seed(store, 'b', {
      createdAt: local(2026, 1, 6),
      durationMs: 3000,
      status: 'failed',
    })
    seed(store, 'c', { createdAt: local(2026, 1, 6), status: 'queued' })
    seed(store, 'd', {
      createdAt: local(2026, 1, 7),
      durationMs: 2000,
      status: 'unknown',
    })
    seed(store, 'e', {
      createdAt: local(2026, 1, 7),
      durationMs: 2000,
      status: 'canceled',
    })
    expect(store.getStatistics()).toEqual({
      averageDurationMs: 2000,
      canceled: 1,
      failed: 1,
      submitted: 1,
      total: 5,
      unknown: 1,
    })
  })

  it('omits the average when no attempt has finished', () => {
    const store = createTestJobStore()
    expect(store.getStatistics()).toEqual({
      canceled: 0,
      failed: 0,
      submitted: 0,
      total: 0,
      unknown: 0,
    })
  })

  it('filters by inclusive creation time range and printer, excluding removed jobs', () => {
    const store = createTestJobStore()
    seed(store, 'a', { createdAt: 1000, status: 'submitted' })
    seed(store, 'b', {
      createdAt: 2000,
      printerName: 'office',
      status: 'submitted',
    })
    seed(store, 'c', { createdAt: 3000, status: 'failed' })
    seed(store, 'd', { createdAt: 2500, status: 'submitted' })
    store.remove('d')
    expect(
      store.getStatistics({ endTime: 3000, startTime: 2000 }),
    ).toMatchObject({
      failed: 1,
      submitted: 1,
      total: 2,
    })
    expect(store.getStatistics({ printerName: 'office' }).total).toBe(1)
  })

  it.each([
    ['day', ['2026-01-04', '2026-01-05', '2026-02-01']],
    ['week', ['2026-W01', '2026-W02', '2026-W05']],
    ['month', ['2026-01', '2026-02']],
    ['printer', ['office', 'printer']],
    ['source', ['desktop', 'web:a']],
    ['status', ['failed', 'submitted']],
  ] as const)('groups by %s', (groupBy, keys) => {
    const store = createTestJobStore()
    seed(store, 'a', { createdAt: local(2026, 1, 4), status: 'submitted' })
    seed(store, 'b', {
      createdAt: local(2026, 1, 5),
      printerName: 'office',
      source: 'web:a',
      status: 'failed',
    })
    seed(store, 'c', { createdAt: local(2026, 1, 5, 23), status: 'submitted' })
    seed(store, 'd', { createdAt: local(2026, 2, 1), status: 'submitted' })
    const { groups } = store.getStatistics({ groupBy })
    expect(groups?.map((group) => group.key)).toEqual(keys)
    expect(groups?.reduce((total, group) => total + group.total, 0)).toBe(4)
    const failed = groups?.find((group) => group.failed > 0)
    expect(failed).toMatchObject({ failed: 1 })
  })

  it('aggregates ten thousand jobs in SQL without loading them', () => {
    const store = createTestJobStore()
    const sqlite = new BetterSqlite3(store.path)
    try {
      const insert = sqlite.prepare(
        `INSERT INTO print_jobs (
          id, owner, source, idempotency_key, request_digest, status,
          printer_name, created_at, updated_at, sequence
        ) VALUES (?, 'desktop', 'desktop', ?, ?, ?, ?, ?, ?, 1)`,
      )
      const statuses = ['submitted', 'failed', 'canceled', 'unknown']
      sqlite.transaction(() => {
        for (let index = 0; index < 10_000; index++) {
          const id = `job-${index}`
          const at = local(2026, 1, 1) + index * 60_000
          insert.run(
            id,
            id,
            id,
            statuses[index % 4],
            `printer-${index % 5}`,
            at,
            at,
          )
        }
      })()
    } finally {
      sqlite.close()
    }
    const startedAt = performance.now()
    const result = store.getStatistics({
      groupBy: 'printer',
      startTime: local(2026, 1, 1),
    })
    const elapsed = performance.now() - startedAt
    expect(result).toMatchObject({
      canceled: 2500,
      failed: 2500,
      submitted: 2500,
      total: 10_000,
      unknown: 2500,
    })
    expect(result.groups).toHaveLength(5)
    expect(elapsed).toBeLessThan(500)
  })
})
