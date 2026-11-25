import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createPreferenceService } from '../main/services/preferences'
import { createPreferenceStore } from '../main/storage/preferences'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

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
    expect(store.load()).toBe('dark')
    preferences.set('system')
    expect(store.load()).toBe('system')
    expect(publish.mock.calls).toEqual([['dark'], ['system']])

    const restored = createPreferenceService({
      onError: vi.fn(),
      publish,
      store,
    })
    expect(restored.initialize('light')).toBe('system')
  })

  it('rejects invalid values and keeps the previous theme if saving fails', () => {
    const publish = vi.fn()
    const failure = new Error('storage unavailable')
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish,
      store: {
        load: () => 'light',
        save: () => {
          throw failure
        },
      },
    })
    expect(() => preferences.set('invalid')).toThrow('Invalid desktop theme')
    expect(() => preferences.set('dark')).toThrow(failure)
    expect(preferences.current()).toBe('light')
    expect(publish).not.toHaveBeenCalled()
  })

  it('reports notification failures without undoing the saved preference', () => {
    const failure = new Error('window unavailable')
    const onError = vi.fn()
    const preferences = createPreferenceService({
      onError,
      publish() {
        throw failure
      },
      store: { load: () => 'light', save() {} },
    })
    expect(preferences.set('dark')).toBe('dark')
    expect(preferences.current()).toBe('dark')
    expect(onError).toHaveBeenCalledWith(failure)
  })
})
