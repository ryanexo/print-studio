import {
  appendFileSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDiagnosticLog } from '../main/infrastructure/diagnostics/log'
import { MAX_LOG_VIEW_BYTES } from '../shared/diagnostics'

describe('daily diagnostic logs', () => {
  let directory: string
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'desktop-diagnostic-log-'))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 29, 23, 59))
  })
  afterEach(() => {
    vi.useRealTimers()
    rmSync(directory, { force: true, recursive: true })
  })
  it('rotates at local midnight and restores a single full day after restart', async () => {
    const log = createDiagnosticLog(directory)
    for (let i = 0; i < 205; i++) {
      log.record({ domain: 'app', level: 'info', message: `entry ${i}` })
    }
    vi.setSystemTime(new Date(2026, 10, 30, 0, 1))
    log.record({ domain: 'app', level: 'info', message: 'new\n\tday' })
    const restored = createDiagnosticLog(directory)
    expect(await restored.list()).toMatchObject({
      date: '2026-11-30',
      dates: ['2026-11-30', '2026-11-29'],
      entries: [expect.stringContaining(JSON.stringify('new\n\tday'))],
      truncated: false,
    })
    const previous = await restored.list('2026-11-29')
    expect(previous.entries).toHaveLength(205)
    expect(previous.entries[0]).toContain('entry 204')
    const missing = await restored.list('2026-11-28')
    expect(missing.entries).toEqual([])
    await expect(restored.list('../notes')).rejects.toThrow()
  })
  it('reports disk usage and reads complete records from the raised viewing window', async () => {
    const log = createDiagnosticLog(directory)
    const daily = join(directory, 'client-2026-11-29.log')
    writeFileSync(daily, 'oversized older entry')
    truncateSync(daily, MAX_LOG_VIEW_BYTES + 1)
    appendFileSync(daily, '\n')
    log.record({ domain: 'app', level: 'info', message: 'older than 5 MiB' })
    const padding = 'x'.repeat(6 * 1024)
    for (let index = 0; index < 900; index++) {
      log.record({ domain: 'app', level: 'info', message: padding })
    }
    log.record({ domain: 'app', level: 'info', message: 'recent\ncontinued' })
    writeFileSync(join(directory, 'client.log'), 'legacy')
    writeFileSync(join(directory, 'unrelated.log'), 'ignored')

    const snapshot = await log.list()
    const bytes = statSync(daily).size
    expect(snapshot).toMatchObject({
      dayBytes: bytes,
      totalBytes: bytes + 6,
      truncated: true,
    })
    expect(snapshot.entries).toHaveLength(902)
    expect(snapshot.entries[0]).toContain(JSON.stringify('recent\ncontinued'))
    expect(snapshot.entries.at(-1)).toContain('older than 5 MiB')
  })

  it('rotates a full segment, counts both files and removes both on clear', async () => {
    const log = createDiagnosticLog(directory)
    const active = join(directory, 'client-2026-11-29.log')
    const archived = join(directory, 'client-2026-11-29.previous.log')
    writeFileSync(active, '')
    truncateSync(active, 32 * 1024 * 1024)
    appendFileSync(active, '\nprevious segment\n')
    log.record({ domain: 'app', level: 'info', message: 'new segment' })
    expect(readdirSync(directory).sort()).toEqual([
      'client-2026-11-29.log',
      'client-2026-11-29.previous.log',
    ])
    const listed = await log.list()
    expect(listed.dayBytes).toBe(
      statSync(active).size + statSync(archived).size,
    )
    expect(listed.entries).toEqual([
      expect.stringContaining('new segment'),
      'previous segment',
    ])
    log.clear()
    expect(await log.list()).toMatchObject({
      dayBytes: 0,
      entries: [],
      totalBytes: 0,
    })
    expect(readdirSync(directory)).toEqual([])
  })

  it('keeps a saved configuration active if retention cleanup fails', async () => {
    const blockedDirectory = join(directory, 'file-instead-of-directory')
    writeFileSync(blockedDirectory, 'unchanged')
    const log = createDiagnosticLog(directory)
    const logging = {
      directory: blockedDirectory,
      enabled: false,
      retentionDays: 1,
    }
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      log.apply(log.prepare(logging))
      expect(log.settings()).toEqual(logging)
      expect(report).toHaveBeenCalledWith(
        '清理过期诊断日志失败',
        expect.any(Error),
      )
    } finally {
      report.mockRestore()
    }
  })

  it('prunes by calendar date, excludes empty days and preserves unrelated files', async () => {
    const log = createDiagnosticLog(directory)
    writeFileSync(join(directory, 'client-2026-11-22.log'), 'expired')
    writeFileSync(join(directory, 'client-2026-11-23.log'), 'retained')
    writeFileSync(join(directory, 'client-2026-11-24.log'), '')
    writeFileSync(join(directory, 'unrelated.log'), 'keep')
    log.record({ domain: 'app', level: 'info', message: 'today' })
    const initial = await log.list()
    expect(initial.dates).toEqual(['2026-11-29', '2026-11-23'])
    log.apply({ directory, enabled: false, retentionDays: 1 })
    const shortened = await log.list()
    expect(shortened.dates).toEqual(['2026-11-29'])
    log.clear()
    const cleared = await log.list()
    expect(cleared.dates).toEqual([])
    expect(readdirSync(directory)).toEqual(['unrelated.log'])
    log.apply({ directory, enabled: true, retentionDays: 7 })
    log.record({ domain: 'app', level: 'info', message: 'after cleanup' })
    const reopened = await log.list()
    expect(reopened.entries).toHaveLength(1)
  })
})
