import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'

import { createDiagnosticLog } from '../main/infrastructure/diagnostics/log'
import { migratePortableData } from '../main/infrastructure/storage/portable-data'
import { removeClientData } from '../main/infrastructure/storage/reset-data'
import { openSettingsStore } from '../main/infrastructure/storage/settings'
import { createClientDataActions } from '../main/services/client-data'
import { RESET_CONFIRMATION } from '../shared/preferences'

it('validates the confirmation and refuses to reset with unfinished jobs', () => {
  const reset = vi.fn()
  const hasUnfinishedJobs = vi.fn(() => true)
  const clearHistory = vi.fn(() => 2)
  const data = createClientDataActions({
    clearHistory,
    hasUnfinishedJobs,
    reset,
  })
  expect(data.clearHistory('all')).toBe(2)
  expect(clearHistory).toHaveBeenCalledWith(-Infinity, Infinity)
  expect(() => data.clearHistory('invalid')).toThrow()
  expect(() =>
    data.reset({ confirmation: `${RESET_CONFIRMATION} `, restart: false }),
  ).toThrow()
  expect(data.reset({ confirmation: RESET_CONFIRMATION, restart: false })).toBe(
    'busy',
  )
  expect(reset).not.toHaveBeenCalled()
  hasUnfinishedJobs.mockReturnValue(false)
  expect(data.reset({ confirmation: RESET_CONFIRMATION, restart: false })).toBe(
    'started',
  )
  expect(data.reset({ confirmation: RESET_CONFIRMATION, restart: true })).toBe(
    'started',
  )
  expect(reset.mock.calls).toEqual([[false], [true]])
})

it('imports portable data once and resets only the active profile', () => {
  const directory = mkdtempSync(join(tmpdir(), 'client-data-'))
  try {
    const userData = join(directory, 'profile')
    const portable = join(directory, 'portable')
    const external = join(directory, 'external')
    for (const path of [userData, portable, external]) {
      mkdirSync(path)
    }
    const old = openSettingsStore(portable)
    old.preferences.save({ theme: 'dark' })
    old.close()
    const exe = join(portable, 'Print Studio.exe')
    const unrelated = join(portable, 'trust.sqlite')
    writeFileSync(unrelated, 'unrelated file'.repeat(8))
    migratePortableData(userData, exe)
    expect(existsSync(join(portable, 'settings.sqlite'))).toBe(true)
    expect(existsSync(join(userData, 'trust.sqlite'))).toBe(false)
    const migrated = openSettingsStore(userData)
    expect(migrated.preferences.load()).toEqual({ theme: 'dark' })
    migrated.close()
    const legacy = openSettingsStore(portable)
    legacy.preferences.save({ theme: 'light' })
    legacy.close()
    migratePortableData(userData, exe)
    expect(existsSync(join(portable, 'settings.sqlite'))).toBe(true)
    const existing = openSettingsStore(userData)
    expect(existing.preferences.load()).toEqual({ theme: 'dark' })
    existing.close()
    writeFileSync(join(userData, 'preferences.json'), '{"theme":"dark"}')
    mkdirSync(join(userData, 'tls', 'generated-test'), { recursive: true })
    writeFileSync(
      join(userData, 'tls', 'generated-test', 'server-key.pem'),
      'key',
    )
    const log = createDiagnosticLog(external)
    log.record({ domain: 'app', level: 'info', message: 'to delete' })
    const exported = join(external, 'export.log')
    writeFileSync(exported, 'keep')
    log.clear(external)
    removeClientData(userData)
    migratePortableData(userData, exe)
    expect(existsSync(join(userData, 'settings.sqlite'))).toBe(false)
    expect(existsSync(join(userData, 'preferences.json'))).toBe(false)
    expect(existsSync(join(userData, 'tls'))).toBe(false)
    expect(existsSync(join(portable, 'settings.sqlite'))).toBe(true)
    expect(existsSync(unrelated)).toBe(true)
    expect(existsSync(exported)).toBe(true)
  } finally {
    rmSync(directory, { force: true, recursive: true })
  }
})
