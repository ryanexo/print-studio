import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createDiagnosticLog } from '../main/infrastructure/diagnostics/log'

describe('diagnostic log cleanup', () => {
  let directory: string

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'desktop-diagnostic-log-'))
  })

  afterEach(() => {
    rmSync(directory, { force: true, recursive: true })
  })

  it('clears current and rotated logs and memory with recording disabled', () => {
    const log = createDiagnosticLog(directory)
    log.record('current log')
    writeFileSync(join(directory, 'client.previous.log'), 'rotated log')
    writeFileSync(join(directory, 'unrelated.log'), 'not managed by the client')
    log.apply({ directory, enabled: false })

    log.clear()
    log.clear()

    expect(log.list()).toEqual([])
    expect(readdirSync(directory)).toEqual(['unrelated.log'])
    expect(log.settings()).toEqual({ directory, enabled: false })
  })

  it('continues recording after a cleanup when recording is enabled', () => {
    const log = createDiagnosticLog(directory)
    log.record('before cleanup')

    log.clear()
    log.record('after cleanup')

    expect(log.list()).toEqual([expect.stringContaining('after cleanup')])
    expect(readdirSync(directory)).toEqual(['client.log'])
  })
})
