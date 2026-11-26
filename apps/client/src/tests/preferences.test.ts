import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPreferenceStore } from '../main/infrastructure/storage/preferences'
import { createPreferenceService } from '../main/services/preferences'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function temporaryFile(content: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
  directories.push(directory)
  const path = join(directory, 'preferences.json')
  writeFileSync(path, content, 'utf8')
  return path
}

describe('desktop preferences', () => {
  it('migrates the legacy theme once and persists subsequent changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
    directories.push(directory)
    const store = createPreferenceStore(join(directory, 'preferences.json'))
    const publish = vi.fn()
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish,
      store,
    })

    expect(preferences.initialize('dark')).toBe('dark')
    expect(store.load()).toEqual({ theme: 'dark' })
    preferences.set('system')
    expect(store.load()).toEqual({ theme: 'system' })
    expect(publish.mock.calls).toEqual([['dark'], ['system']])

    const restored = createPreferenceService({
      onError: vi.fn(),
      publish,
      store,
    })
    expect(restored.initialize('light')).toBe('system')
  })

  it('reads legacy files that only contain a theme', () => {
    const store = createPreferenceStore(
      temporaryFile(JSON.stringify({ theme: 'dark' })),
    )
    expect(store.load()).toEqual({ theme: 'dark' })
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish: vi.fn(),
      store,
    })
    expect(preferences.current()).toBe('dark')
    expect(preferences.printPreferences()).toEqual({
      renderTimeoutMs: 60000,
      submitTimeoutMs: 30000,
      warningPolicy: 'block',
    })
  })

  it('stores print preferences alongside the theme and restores them', () => {
    const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
    directories.push(directory)
    const store = createPreferenceStore(join(directory, 'preferences.json'))
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish: vi.fn(),
      store,
    })
    expect(preferences.printPreferences()).toEqual({
      renderTimeoutMs: 60000,
      submitTimeoutMs: 30000,
      warningPolicy: 'block',
    })
    preferences.set('dark')
    expect(
      preferences.setPrint({
        renderTimeoutMs: 90000,
        submitTimeoutMs: 60000,
        warningPolicy: 'allow',
      }),
    ).toEqual({
      renderTimeoutMs: 90000,
      submitTimeoutMs: 60000,
      warningPolicy: 'allow',
    })
    expect(preferences.current()).toBe('dark')
    expect(store.load()).toEqual({
      print: {
        renderTimeoutMs: 90000,
        submitTimeoutMs: 60000,
        warningPolicy: 'allow',
      },
      theme: 'dark',
    })

    const restored = createPreferenceService({
      onError: vi.fn(),
      publish: vi.fn(),
      store,
    })
    expect(restored.current()).toBe('dark')
    expect(restored.printPreferences().submitTimeoutMs).toBe(60000)
  })

  it('rejects invalid values and keeps the previous theme if saving fails', () => {
    const publish = vi.fn()
    const failure = new Error('storage unavailable')
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish,
      store: {
        load() {
          return { theme: 'light' as const }
        },
        save: () => {
          throw failure
        },
      },
    })
    expect(() => preferences.set('invalid')).toThrow('Invalid desktop theme')
    expect(() => preferences.set('dark')).toThrow(failure)
    expect(preferences.current()).toBe('light')
    expect(publish).not.toHaveBeenCalled()
    expect(() =>
      preferences.setPrint({
        renderTimeoutMs: 0,
        submitTimeoutMs: 30000,
        warningPolicy: 'block',
      }),
    ).toThrow('Invalid print preferences')
    expect(() =>
      preferences.setPrint({
        renderTimeoutMs: 60000,
        submitTimeoutMs: 30000,
        warningPolicy: 'skip',
      }),
    ).toThrow('Invalid print preferences')
  })

  it('reports notification failures without undoing the saved preference', () => {
    const failure = new Error('window unavailable')
    const onError = vi.fn()
    const preferences = createPreferenceService({
      onError,
      publish() {
        throw failure
      },
      store: {
        load() {
          return { theme: 'light' as const }
        },
        save() {},
      },
    })
    expect(preferences.set('dark')).toBe('dark')
    expect(preferences.current()).toBe('dark')
    expect(onError).toHaveBeenCalledWith(failure)
  })
})
