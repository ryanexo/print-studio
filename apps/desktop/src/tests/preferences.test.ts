import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDiagnosticLog } from '../main/infrastructure/diagnostics/log'
import { openSettingsStore } from '../main/infrastructure/storage/settings'
import { createGeneralPreferences } from '../main/services/general-preferences'
import { createPreferenceService } from '../main/services/preferences'

const directories: string[] = []

const closeStores: (() => void)[] = []

afterEach(() => {
  closeStores.splice(0).forEach((close) => close())
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function openPreferences(directory: string) {
  const store = openSettingsStore(directory)
  closeStores.push(store.close)
  return store.preferences
}

function temporaryFile(content: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
  directories.push(directory)
  const path = join(directory, 'preferences.json')
  writeFileSync(path, content, 'utf8')
  return directory
}

describe('desktop preferences', () => {
  it('defaults to the system theme when no preference exists', () => {
    const save = vi.fn()
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish: vi.fn(),
      store: { load: () => undefined, save },
    })

    expect(preferences.current()).toBe('system')
    expect(preferences.initialize(undefined)).toBe('system')
    expect(save).toHaveBeenCalledExactlyOnceWith({ theme: 'system' })
  })

  it('migrates the legacy theme once and persists subsequent changes', () => {
    const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
    directories.push(directory)
    const store = openPreferences(directory)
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
    const store = openPreferences(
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
      maxPages: 2000,
      renderTimeoutMs: 60000,
      submitTimeoutMs: 30000,
      warningPolicy: 'allow',
    })
  })

  it('adds the default page limit to existing print settings without resetting them', () => {
    const store = openPreferences(
      temporaryFile(
        JSON.stringify({
          print: {
            renderTimeoutMs: 90000,
            submitTimeoutMs: 45000,
            warningPolicy: 'block',
          },
        }),
      ),
    )
    expect(store.load()?.print).toEqual({
      maxPages: 2000,
      renderTimeoutMs: 90000,
      submitTimeoutMs: 45000,
      warningPolicy: 'block',
    })
  })

  it('stores print preferences alongside the theme and restores them', () => {
    const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
    directories.push(directory)
    const store = openPreferences(directory)
    const preferences = createPreferenceService({
      onError: vi.fn(),
      publish: vi.fn(),
      store,
    })
    expect(preferences.printPreferences()).toEqual({
      maxPages: 2000,
      renderTimeoutMs: 60000,
      submitTimeoutMs: 30000,
      warningPolicy: 'allow',
    })
    preferences.set('dark')
    expect(
      preferences.setPrint({
        maxPages: 3200,
        renderTimeoutMs: 90000,
        submitTimeoutMs: 60000,
        warningPolicy: 'allow',
      }),
    ).toEqual({
      maxPages: 3200,
      renderTimeoutMs: 90000,
      submitTimeoutMs: 60000,
      warningPolicy: 'allow',
    })
    expect(preferences.current()).toBe('dark')
    expect(store.load()).toEqual({
      print: {
        maxPages: 3200,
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
    expect(restored.printPreferences().maxPages).toBe(3200)
    for (const maxPages of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() =>
        restored.setPrint({ ...restored.printPreferences(), maxPages }),
      ).toThrow('Invalid print preferences')
    }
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
        maxPages: 2000,
        renderTimeoutMs: 0,
        submitTimeoutMs: 30000,
        warningPolicy: 'block',
      }),
    ).toThrow('Invalid print preferences')
    expect(() =>
      preferences.setPrint({
        maxPages: 2000,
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

describe('general preferences', () => {
  it('remembers the close choice in one write and restores the tray if saving fails', () => {
    const failure = new Error('write failed')
    const save = vi.fn()
    let trayEnabled = true
    const general = createGeneralPreferences({
      logging: createDiagnosticLog(),
      login: { current: () => null, set: vi.fn() },
      onError: vi.fn(),
      onJobRetentionChanged: vi.fn(),
      store: createPreferenceService({
        onError: vi.fn(),
        publish: vi.fn(),
        store: { load: () => undefined, save },
      }),
      tray: {
        enabled: () => trayEnabled,
        setEnabled: (value) => {
          trayEnabled = value
        },
      },
    })
    expect(() =>
      general.set({ kind: 'rememberWindowClose', value: true }),
    ).toThrow()
    expect(save).not.toHaveBeenCalled()
    save.mockImplementationOnce(() => {
      throw failure
    })
    expect(() =>
      general.set({ kind: 'rememberWindowClose', value: 'exit' }),
    ).toThrow(failure)
    expect(general.current()).toMatchObject({
      closeBehavior: 'ask',
      trayEnabled: true,
    })

    save.mockClear()
    expect(
      general.set({ kind: 'rememberWindowClose', value: 'exit' }),
    ).toMatchObject({
      closeBehavior: 'direct',
      trayEnabled: false,
    })
    expect(save).toHaveBeenCalledExactlyOnceWith({
      closeBehavior: 'direct',
      trayEnabled: false,
    })

    save.mockClear()
    expect(
      general.set({ kind: 'rememberWindowClose', value: 'hide' }),
    ).toMatchObject({
      closeBehavior: 'direct',
      trayEnabled: true,
    })
    expect(save).toHaveBeenCalledExactlyOnceWith({
      closeBehavior: 'direct',
      trayEnabled: true,
    })
  })

  it('applies system and disk settings and restores log and tray preferences', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'desktop-preferences-'))
    directories.push(directory)
    const store = openPreferences(directory)
    const options = {
      onError: vi.fn(),
      onJobRetentionChanged: vi.fn(),
      publish: vi.fn(),
      store,
    }
    let atLogin = false
    let trayEnabled = false
    const login = {
      current: () => atLogin,
      set: (value: boolean) => {
        atLogin = value
      },
    }
    const tray = {
      enabled: () => trayEnabled,
      setEnabled: (value: boolean) => {
        trayEnabled = value
      },
    }
    const logging = createDiagnosticLog(join(directory, 'logs'))
    const general = createGeneralPreferences({
      ...options,
      logging,
      login,
      store: createPreferenceService(options),
      tray,
    })
    expect(
      general.set({ kind: 'launchAtLogin', value: true }).launchAtLogin,
    ).toBe(true)
    expect(general.current()).toMatchObject({
      closeBehavior: 'ask',
      jobRetentionDays: 30,
      trayEnabled: true,
    })
    expect(general.set({ kind: 'trayEnabled', value: false }).trayEnabled).toBe(
      false,
    )
    general.set({ kind: 'closeBehavior', value: 'direct' })
    general.set({ kind: 'jobRetentionDays', value: 15 })
    expect(options.onJobRetentionChanged).toHaveBeenCalledOnce()
    expect(() =>
      general.set({
        kind: 'logDirectory',
        value: 'relative',
      }),
    ).toThrow()
    const custom = join(directory, 'custom')
    general.set({ kind: 'logDirectory', value: custom })
    expect(() => general.set({ kind: 'logRetentionDays', value: 0 })).toThrow()
    general.set({ kind: 'logRetentionDays', value: 12 })
    logging.record({ domain: 'app', level: 'info', message: 'written' })
    general.set({ kind: 'loggingEnabled', value: false })
    expect(() => general.set({ kind: 'logRetentionDays', value: 7 })).toThrow(
      '请先开启日志记录',
    )
    expect(() =>
      general.set({ kind: 'logDirectory', value: directory }),
    ).toThrow('请先开启日志记录')
    expect(general.current().logging).toEqual({
      directory: custom,
      enabled: false,
      retentionDays: 12,
    })
    logging.record({ domain: 'app', level: 'info', message: 'not written' })
    const snapshot = await logging.list()
    const text = readFileSync(
      join(custom, `client-${snapshot.date}.log`),
      'utf8',
    )
    expect(text).toContain('written')
    expect(text).not.toContain('not written')
    expect(snapshot.entries).toHaveLength(1)
    tray.setEnabled(true)
    const restored = createGeneralPreferences({
      ...options,
      logging: createDiagnosticLog(),
      login,
      store: createPreferenceService(options),
      tray,
    })
    expect(restored.current()).toEqual({
      closeBehavior: 'direct',
      jobRetentionDays: 15,
      launchAtLogin: true,
      logging: { directory: custom, enabled: false, retentionDays: 12 },
      loggingWriteFailed: false,
      trayEnabled: false,
    })
  })
})
