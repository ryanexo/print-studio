import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDiagnosticLog } from '../main/infrastructure/diagnostics/log'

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
      log.record(`entry ${i}`)
    }
    vi.setSystemTime(new Date(2026, 10, 30, 0, 1))
    log.record('new\n\tday')
    const restored = createDiagnosticLog(directory)
    expect(await restored.list()).toEqual({
      date: '2026-11-30',
      dates: ['2026-11-30', '2026-11-29'],
      entries: [expect.stringContaining('new\n\tday')],
    })
    const previous = await restored.list('2026-11-29')
    expect(previous.entries).toHaveLength(205)
    expect(previous.entries[0]).toContain('entry 204')
    const missing = await restored.list('2026-11-28')
    expect(missing.entries).toEqual([])
    await expect(restored.list('../notes')).rejects.toThrow()
  })
  it('reads complete recent records from a large daily file', async () => {
    const log = createDiagnosticLog(directory)
    const longEntry = '旧'.repeat(2 * 1024 * 1024)
    log.record('before')
    log.record('long\n' + longEntry)
    log.record('recent\ncontinued')

    const snapshot = await log.list()
    expect(snapshot.entries).toEqual([
      expect.stringContaining('recent\ncontinued'),
    ])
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
    log.record('today')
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
    log.record('after cleanup')
    const reopened = await log.list()
    expect(reopened.entries).toHaveLength(1)
  })
})
