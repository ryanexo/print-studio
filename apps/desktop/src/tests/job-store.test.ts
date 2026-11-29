import BetterSqlite3 from 'better-sqlite3'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import type { JobRecord } from '../main/core/job-model'
import type { PrintRequest } from '../shared/contracts'

import { openJobStore } from '../main/infrastructure/storage/job-store'
import { createTestJobStore } from './support/job-store'

function request(input: Record<string, unknown> = {}): PrintRequest {
  return {
    copies: 2,
    document: { pages: [{ height: 297, width: 210 }] },
    idempotencyKey: 'order-1',
    input,
    options: { mode: 'silent' },
    printerName: 'printer',
  }
}

/** 恢复后的请求使用任务记录中的去重键。 */
function restored(key: string, input: Record<string, unknown> = {}) {
  return { ...request(input), idempotencyKey: key }
}

function record(id: string, overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    hasContent: true,
    idempotencyKey: `key-${id}`,
    job: {
      createdAt: 1000,
      id,
      printerName: 'printer',
      sequence: 1,
      source: 'desktop',
      status: 'queued',
      updatedAt: 1000,
      warnings: [],
    },
    metadata: {
      copies: 2,
      format: 'template',
      options: { mode: 'silent' },
      pages: 1,
    },
    owner: 'desktop',
    requestDigest: `digest-${id}`,
    ...overrides,
  }
}

/** 推进任务阶段并返回新的记录。 */
function advance(
  current: JobRecord,
  status: JobRecord['job']['status'],
  at: number,
): JobRecord {
  return {
    ...current,
    job: {
      ...current.job,
      sequence: current.job.sequence + 1,
      status,
      updatedAt: at,
    },
  }
}

function countFiles(directory: string): number {
  if (!existsSync(directory)) {
    return 0
  }
  return readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  }).filter((entry) => entry.isFile()).length
}

describe('structured job store', () => {
  it('creates, restores and updates structured records', () => {
    const store = createTestJobStore()
    const created = record('job-1')
    store.create(created, request({ order: 7 }), {
      actor: 'desktop',
      eventType: 'queued',
    })

    expect(store.load()).toEqual([created])
    expect(store.loadRequest('job-1')).toEqual(
      restored('key-job-1', { order: 7 }),
    )

    const paused: JobRecord = {
      ...advance(created, 'queued', 1500),
      metadata: { ...created.metadata, paused: true },
    }
    store.update(paused, { event: { actor: 'desktop', eventType: 'paused' } })
    expect(store.load()[0]).toEqual(paused)
    expect(store.listEvents('job-1')).toEqual([
      expect.objectContaining({ eventType: 'queued', timestamp: 1000 }),
      expect.objectContaining({ eventType: 'paused', timestamp: 1500 }),
    ])
  })

  it('records attempt stages with timestamps and duration', () => {
    const store = createTestJobStore()
    let current = record('job-1')
    store.create(current, request(), { actor: 'desktop', eventType: 'queued' })

    current = { ...advance(current, 'rendering', 2000), attemptId: 'attempt-1' }
    store.update(current, {
      attempt: {
        copies: 2,
        id: 'attempt-1',
        kind: 'start',
        printerName: 'printer',
      },
      event: { actor: 'system', eventType: 'rendering' },
    })
    current = advance(current, 'previewing', 2500)
    store.update(current, {
      attempt: {
        id: 'attempt-1',
        kind: 'stage',
        pages: 3,
        status: 'previewing',
        warnings: ['Missing image'],
      },
    })
    current = { ...advance(current, 'failed', 4000), attemptId: undefined }
    current.job.error = 'Paper jam'
    store.update(current, {
      attempt: {
        error: 'Paper jam',
        id: 'attempt-1',
        kind: 'stage',
        status: 'failed',
        warnings: ['Missing image'],
      },
      event: {
        actor: 'system',
        detail: { error: 'Paper jam' },
        eventType: 'failed',
      },
    })

    expect(store.listAttempts('job-1')).toEqual([
      {
        attemptNumber: 1,
        copies: 2,
        durationMs: 2000,
        error: 'Paper jam',
        finishedAt: 4000,
        hasArtifact: false,
        id: 'attempt-1',
        jobId: 'job-1',
        pages: 3,
        previewingAt: 2500,
        printerName: 'printer',
        startedAt: 2000,
        status: 'failed',
        warnings: ['Missing image'],
      },
    ])
    expect(store.listEvents('job-1').at(-1)).toMatchObject({
      attemptId: 'attempt-1',
      detail: { error: 'Paper jam' },
      eventType: 'failed',
    })
  })

  it('numbers attempts per job and keeps finished attempts unchanged', () => {
    const store = createTestJobStore()
    let current = record('job-1')
    store.create(current, request(), { actor: 'desktop', eventType: 'queued' })
    for (const [index, id] of ['a', 'b'].entries()) {
      current = advance(current, 'rendering', 2000 + index * 1000)
      store.update(current, {
        attempt: { copies: 1, id, kind: 'start', printerName: 'printer' },
      })
      current = advance(current, 'queued', 2500 + index * 1000)
      store.update(current, {
        attempt: { id, kind: 'stage', status: 'interrupted', warnings: [] },
      })
    }
    // 已结束的尝试不会被迟到的阶段写入覆盖。
    expect(() =>
      store.update(advance(current, 'queued', 9000), {
        attempt: { id: 'a', kind: 'stage', status: 'submitted', warnings: [] },
      }),
    ).toThrow('Print attempt is not active for this job')
    expect(store.load()[0]?.job.updatedAt).toBe(current.job.updatedAt)
    expect(
      store.listAttempts('job-1').map(({ attemptNumber, id, status }) => {
        return { attemptNumber, id, status }
      }),
    ).toEqual([
      { attemptNumber: 1, id: 'a', status: 'interrupted' },
      { attemptNumber: 2, id: 'b', status: 'interrupted' },
    ])
  })

  it('rolls back the job row when a write in the same transaction fails', () => {
    const store = createTestJobStore()
    const current = record('job-1')
    store.create(current, request(), { actor: 'desktop', eventType: 'queued' })
    // 同一尝试 ID 重复创建会违反主键，任务状态和事件必须一并回滚。
    const rendering = advance(current, 'rendering', 2000)
    store.update(rendering, {
      attempt: { copies: 1, id: 'dup', kind: 'start', printerName: 'printer' },
    })
    expect(() =>
      store.update(advance(rendering, 'submitting', 3000), {
        attempt: {
          copies: 1,
          id: 'dup',
          kind: 'start',
          printerName: 'printer',
        },
        event: { actor: 'system', eventType: 'submitting' },
      }),
    ).toThrow()
    expect(store.load()[0]?.job).toMatchObject({
      sequence: 2,
      status: 'rendering',
    })
    expect(store.listEvents('job-1').map((event) => event.eventType)).toEqual([
      'queued',
    ])
  })

  it('rejects updates for missing or removed jobs', () => {
    const store = createTestJobStore()
    expect(() => store.update(record('missing'))).toThrow(
      'Print job does not exist',
    )
    store.create(record('job-1'), request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.remove('job-1')
    expect(() => store.update(record('job-1'))).toThrow(
      'Print job does not exist',
    )
  })

  it('deduplicates idempotency keys per owner, including removed jobs', () => {
    const store = createTestJobStore()
    const first = record('job-1')
    store.create(first, request(), { actor: 'desktop', eventType: 'queued' })
    expect(() =>
      store.create(
        record('job-2', { idempotencyKey: 'key-job-1' }),
        request(),
        {
          actor: 'desktop',
          eventType: 'queued',
        },
      ),
    ).toThrow()
    store.create(
      record('job-3', { idempotencyKey: 'key-job-1', owner: 'web:other' }),
      request(),
      { actor: 'web:other', eventType: 'queued' },
    )

    store.update(advance(first, 'submitted', 2000))
    store.remove('job-1')
    expect(store.load().map((entry) => entry.job.id)).toEqual(['job-3'])
    expect(store.findRemoved('desktop', 'key-job-1')).toEqual({
      idempotencyKey: 'key-job-1',
      job: expect.objectContaining({ id: 'job-1', status: 'submitted' }),
      owner: 'desktop',
      requestDigest: 'digest-job-1',
    })
    expect(store.findRemoved('web:other', 'key-job-1')).toBeUndefined()
    // 软删除只保留收据，打印内容、尝试和事件一并清理。
    expect(store.loadRequest('job-1')).toBeNull()
    expect(store.listEvents('job-1')).toEqual([])
  })

  it('shares identical snapshots and releases them only when unreferenced', () => {
    const store = createTestJobStore()
    store.create(record('job-1'), request({ shared: true }), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.create(
      record('job-2', { idempotencyKey: 'other' }),
      request({ shared: true }),
      { actor: 'desktop', eventType: 'queued' },
    )
    const sqlite = new BetterSqlite3(store.path, { readonly: true })
    const snapshots = () =>
      (
        sqlite
          .prepare('SELECT count(*) AS total FROM print_snapshots')
          .get() as {
          total: number
        }
      ).total
    try {
      expect(snapshots()).toBe(2)
      store.pruneContent('job-1')
      expect(store.load()[0]?.hasContent).toBe(false)
      expect(store.loadRequest('job-2')).toEqual(
        restored('other', { shared: true }),
      )
      expect(snapshots()).toBe(2)
      store.pruneContent('job-2')
      expect(snapshots()).toBe(0)
    } finally {
      sqlite.close()
    }
  })

  it('stores large snapshots as artifacts and removes them with the last reference', () => {
    const store = createTestJobStore({ inlineSnapshotBytes: 64 })
    const artifacts = join(store.directory, 'artifacts')
    const large = request({ text: 'x'.repeat(256) })
    store.create(record('job-1'), large, {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.create(record('job-2', { idempotencyKey: 'other' }), large, {
      actor: 'desktop',
      eventType: 'queued',
    })
    // 只有超过阈值的业务数据外置，模板仍内联。
    expect(countFiles(join(artifacts, 'snapshots'))).toBe(1)
    expect(store.loadRequest('job-2')).toEqual({
      ...large,
      idempotencyKey: 'other',
    })
    store.remove('job-1')
    expect(countFiles(join(artifacts, 'snapshots'))).toBe(1)
    store.remove('job-2')
    expect(countFiles(join(artifacts, 'snapshots'))).toBe(0)
  })

  it('removes externalized snapshot files when the transaction fails', () => {
    const store = createTestJobStore({ inlineSnapshotBytes: 64 })
    store.create(record('job-1'), request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    expect(() =>
      store.create(
        record('job-1', { idempotencyKey: 'conflicting-id' }),
        request({ text: 'y'.repeat(256) }),
        { actor: 'desktop', eventType: 'queued' },
      ),
    ).toThrow()
    expect(countFiles(join(store.directory, 'artifacts', 'snapshots'))).toBe(0)
  })

  it('saves attempt artifacts and cleans them when content is pruned', () => {
    const store = createTestJobStore()
    const current = advance(record('job-1'), 'rendering', 2000)
    store.create(record('job-1'), request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.update(current, {
      attempt: { copies: 1, id: 'attempt-1', kind: 'start', printerName: 'p' },
    })
    store.saveArtifact('attempt-1', Buffer.from('%PDF-1.7'))
    expect(store.listAttempts('job-1')[0]?.hasArtifact).toBe(true)
    expect(countFiles(join(store.directory, 'artifacts', 'jobs'))).toBe(1)
    expect(() => store.saveArtifact('missing', Buffer.from(''))).toThrow(
      'Print attempt does not exist',
    )

    store.pruneContent('job-1')
    expect(store.listAttempts('job-1')[0]?.hasArtifact).toBe(false)
    expect(countFiles(join(store.directory, 'artifacts', 'jobs'))).toBe(0)
  })

  it('returns null and reports when a snapshot no longer matches the request contract', () => {
    const onError = vi.fn()
    const store = createTestJobStore({ onError })
    store.create(record('job-1'), request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    const sqlite = new BetterSqlite3(store.path)
    try {
      sqlite
        .prepare(
          "UPDATE print_snapshots SET content = ? WHERE kind = 'document'",
        )
        .run(JSON.stringify({ pages: 'broken' }))
    } finally {
      sqlite.close()
    }
    expect(store.loadRequest('job-1')).toBeNull()
    expect(onError).toHaveBeenCalledOnce()
  })

  it('reopens the current database without changing existing records', () => {
    const store = createTestJobStore()
    const created = record('job-1', { queuePosition: 1 })
    store.create(created, request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.close()

    const reopened = openJobStore(store.path)
    try {
      expect(reopened.load()).toEqual([created])
      expect(reopened.listEvents('job-1')).toEqual([
        expect.objectContaining({ eventType: 'queued', timestamp: 1000 }),
      ])
      reopened.reorder(['job-1'])
      expect(reopened.load()[0]?.queuePosition).toBe(1)
    } finally {
      reopened.close()
    }
  })

  it('adds queue positions to an existing task database without losing records', () => {
    const store = createTestJobStore()
    const created = record('existing-job')
    store.create(created, request(), { actor: 'desktop', eventType: 'queued' })
    store.close()

    const database = new BetterSqlite3(store.path)
    try {
      database.exec('ALTER TABLE print_jobs DROP COLUMN queue_position')
    } finally {
      database.close()
    }

    const reopened = openJobStore(store.path)
    try {
      expect(reopened.load()).toEqual([created])
      expect(reopened.listEvents(created.job.id)).toHaveLength(1)
      reopened.reorder([created.job.id])
      expect(reopened.load()[0]?.queuePosition).toBe(1)
    } finally {
      reopened.close()
    }
  })

  it('persists queue positions and omits them when absent', () => {
    const store = createTestJobStore()
    const first = record('job-1', { queuePosition: 1 })
    const second = record('job-2', { queuePosition: 2 })
    store.create(first, request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.create(
      second,
      { ...request(), idempotencyKey: 'key-job-2' },
      {
        actor: 'desktop',
        eventType: 'queued',
      },
    )
    expect(store.load().map((entry) => entry.queuePosition)).toEqual([1, 2])

    store.update({
      ...advance(second, 'submitted', 2000),
      queuePosition: undefined,
    })
    expect(
      store.load().find((entry) => entry.job.id === 'job-2')?.queuePosition,
    ).toBeUndefined()
  })

  it('rewrites queue positions in the given order', () => {
    const store = createTestJobStore()
    for (const id of ['job-1', 'job-2', 'job-3']) {
      store.create(record(id, { queuePosition: 1 }), request(), {
        actor: 'desktop',
        eventType: 'queued',
      })
    }
    store.reorder(['job-3', 'job-1', 'job-2'])
    expect(store.load().map((entry) => entry.queuePosition)).toEqual([2, 3, 1])
  })

  it('reads attempt artifacts and reports the latest one per job', () => {
    const store = createTestJobStore()
    store.create(record('job-1'), request(), {
      actor: 'desktop',
      eventType: 'queued',
    })
    store.create(
      record('job-2'),
      { ...request(), idempotencyKey: 'key-job-2' },
      {
        actor: 'desktop',
        eventType: 'queued',
      },
    )
    store.update(advance(record('job-1'), 'rendering', 2000), {
      attempt: { copies: 1, id: 'attempt-1a', kind: 'start', printerName: 'p' },
    })
    store.update(advance(record('job-2'), 'rendering', 2000), {
      attempt: { copies: 1, id: 'attempt-2a', kind: 'start', printerName: 'p' },
    })
    // 任务 1 回到排队后再次执行，产生第二次尝试。
    store.update(
      advance(advance(record('job-1'), 'queued', 2100), 'rendering', 2200),
      {
        attempt: {
          copies: 1,
          id: 'attempt-1b',
          kind: 'start',
          printerName: 'p',
        },
      },
    )
    store.saveArtifact('attempt-1a', Buffer.from('old'))
    store.saveArtifact('attempt-2a', Buffer.from('current'))

    expect(store.loadArtifact('job-1', 'attempt-1a')?.toString()).toBe('old')
    expect(store.loadArtifact('job-2', 'attempt-2a')?.toString()).toBe(
      'current',
    )
    expect(store.loadArtifact('job-1', 'attempt-2a')).toBeNull()
    expect(store.loadArtifact('job-2', 'missing')).toBeNull()

    // 最新一次尝试决定预览可用性；较早尝试的产物不影响结果。
    expect(store.latestArtifacts(['job-1', 'job-2'])).toEqual(
      new Set(['job-2']),
    )
    expect(store.latestArtifacts([])).toEqual(new Set())
  })
})
