import { describe, expect, it } from 'vitest'

import type { DiagnosticEntry } from '../shared/diagnostics'

import { diagnosticRow, formatLogSize } from '../renderer/utils/diagnostic-view'
import {
  formatDiagnosticDetails,
  formatDiagnosticEntry,
  parseDiagnosticEntry,
} from '../shared/diagnostics'

describe('structured diagnostic entries', () => {
  it('round-trips fields while keeping multiline messages inside one record', () => {
    const entry: DiagnosticEntry = {
      details: {
        code: 'PAIRING_INVALID',
        origin: 'https://office.example',
        sessionId: 'session-1',
      },
      domain: 'pairing',
      event: 'pairing.authorization',
      level: 'warn',
      message: '配对被拒\n第二行',
      outcome: 'rejected',
    }
    const body = formatDiagnosticEntry(entry)
    expect(body).not.toContain('\n')
    expect(parseDiagnosticEntry(body)).toEqual(entry)
    expect(diagnosticRow(`2026-11-29T10:00:00.000Z ${body}`, 0)).toMatchObject({
      kind: 'pairing',
      message: entry.message,
      technical: expect.stringContaining('code=PAIRING_INVALID'),
    })
    expect(formatDiagnosticDetails({ note: 'a "quoted" note' })).toBe(
      'note="a \\"quoted\\" note"',
    )
  })

  it('accepts the earlier prefix format and formats actual disk usage', () => {
    expect(parseDiagnosticEntry('服务启动：ws://127.0.0.1')).toBeNull()
    expect(parseDiagnosticEntry('[info][app] 应用启动 version=1.5.0')).toEqual({
      domain: 'app',
      level: 'info',
      message: '应用启动 version=1.5.0',
    })
    expect(formatLogSize(0)).toBe('0 B')
    expect(formatLogSize(24 * 1024 * 1024)).toBe('24 MiB')
  })
})
