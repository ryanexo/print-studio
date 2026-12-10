import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_CONNECTION_CONFIG } from '../main/core/config'
import { storageNames } from '../main/infrastructure/storage/data-layout'
import { openSettingsStore } from '../main/infrastructure/storage/settings'
import { createPrinterSettings } from '../main/services/printer-settings'

const directories: string[] = []
const closes = new Set<() => void>()
const systemPrinter = {
  description: '',
  displayName: 'Office',
  isDefault: true,
  name: 'office',
}
const alternate = {
  description: '',
  displayName: 'Labels',
  isDefault: false,
  name: 'labels',
}

function temporaryDirectory(): string {
  const path = mkdtempSync(join(tmpdir(), 'desktop-settings-'))
  directories.push(path)
  return path
}

function open(path: string) {
  const store = openSettingsStore(path)
  closes.add(store.close)
  return {
    ...store,
    close() {
      closes.delete(store.close)
      store.close()
    },
  }
}

/** 写入旧客户端保存的原始记录，绕过当前版本的保存校验。 */
function writeStoredConnection(path: string, value: unknown): void {
  const database = new DatabaseSync(join(path, storageNames.settings))
  try {
    database
      .prepare("UPDATE settings SET value = ? WHERE key = 'connection'")
      .run(JSON.stringify(value))
  } finally {
    database.close()
  }
}

afterEach(() => {
  for (const close of closes) {
    close()
  }
  closes.clear()
  for (const path of directories.splice(0)) {
    rmSync(path, { force: true, recursive: true })
  }
})

describe('desktop settings store', () => {
  it('imports legacy settings from the user data directory into the storage directory', () => {
    const storageDirectory = temporaryDirectory()
    const legacyDirectory = temporaryDirectory()
    writeFileSync(
      join(legacyDirectory, 'preferences.json'),
      JSON.stringify({ theme: 'dark' }),
    )
    const store = openSettingsStore(storageDirectory, legacyDirectory)
    closes.add(store.close)
    expect(store.preferences.load()).toEqual({ theme: 'dark' })
  })

  it('retries an incomplete import and keeps database settings across restarts', () => {
    const path = temporaryDirectory()
    const preferencesPath = join(path, 'preferences.json')
    const connectionPath = join(path, 'connection.json')
    writeFileSync(preferencesPath, JSON.stringify({ theme: 'dark' }))
    writeFileSync(connectionPath, '[')
    expect(() => open(path)).toThrow()

    writeFileSync(preferencesPath, JSON.stringify({ theme: 'system' }))
    writeFileSync(
      connectionPath,
      JSON.stringify({ ...DEFAULT_CONNECTION_CONFIG, port: 17891 }),
    )
    const imported = open(path)
    expect(imported.preferences.load()).toEqual({ theme: 'system' })
    expect(imported.connection.load().port).toBe(17891)
    imported.preferences.save({ trayEnabled: true })
    imported.connection.save({ ...imported.connection.load(), port: 17892 })
    imported.close()

    writeFileSync(preferencesPath, JSON.stringify({ theme: 'light' }))
    writeFileSync(connectionPath, '[')
    const restored = open(path)
    expect(restored.preferences.load()).toEqual({
      theme: 'system',
      trayEnabled: true,
    })
    expect(restored.connection.load().port).toBe(17892)
  })

  it.each([
    { legacy: {}, source: 'database' },
    {
      legacy: { allowedOrigins: ['https://office.example.com'] },
      source: 'database',
    },
    { legacy: {}, source: 'legacy file' },
    {
      legacy: { allowedOrigins: ['https://office.example.com'] },
      source: 'legacy file',
    },
  ])(
    'loads connection settings from $source without a manual allowlist ($legacy)',
    ({ legacy, source }) => {
      const path = temporaryDirectory()
      const config = {
        certificatePath: 'server.pem',
        host: '127.0.0.1',
        keyPath: 'server-key.pem',
        pairingMode: 'code',
        port: 17891,
        tlsEnabled: true,
      }
      const stored = { ...config, ...legacy }
      if (source === 'database') {
        open(path).close()
        writeStoredConnection(path, stored)
      } else {
        writeFileSync(join(path, 'connection.json'), JSON.stringify(stored))
      }

      expect(open(path).connection.load()).toEqual(config)
    },
  )

  it('fills an unset default when the system later reports one', async () => {
    const path = temporaryDirectory()
    const store = open(path)
    store.printers.save({ defaultPrinter: null })
    const listPrinters = vi.fn(async () => [alternate])
    const settings = createPrinterSettings({
      listPrinters,
      store: store.printers,
    })

    await settings.initialize()
    expect(settings.current().defaultPrinter).toBeNull()
    listPrinters.mockResolvedValue([alternate, systemPrinter])
    await settings.listPrinters(true)
    expect(settings.silentTarget()).toBe(systemPrinter.name)
    expect(store.printers.load().defaultPrinter).toBe(systemPrinter.name)
  })

  it('initializes once, persists printer changes and resolves the last successful submission', async () => {
    const path = temporaryDirectory()
    const store = open(path)
    const listPrinters = vi.fn(async () => [systemPrinter, alternate])
    const settings = createPrinterSettings({
      listPrinters,
      store: store.printers,
    })
    await settings.initialize()
    expect(settings.silentTarget()).toBe(systemPrinter.name)
    await settings.set({ kind: 'defaultPrinter', value: alternate.name })
    await settings.set({ kind: 'silentPrinter', value: { mode: 'last' } })
    expect(settings.silentTarget()).toBe(alternate.name)
    settings.recordSubmission(systemPrinter.name)
    store.close()

    const restored = createPrinterSettings({
      listPrinters,
      store: open(path).printers,
    })
    listPrinters.mockClear()
    await restored.initialize()
    expect(listPrinters).not.toHaveBeenCalled()
    expect(restored.current().defaultPrinter).toBe(alternate.name)
    expect(restored.silentTarget()).toBe(systemPrinter.name)
    await expect(
      restored.set({
        kind: 'silentPrinter',
        value: { mode: 'specified', printerName: 'missing' },
      }),
    ).rejects.toThrow()
    expect(restored.silentTarget()).toBe(systemPrinter.name)
    await restored.set({
      kind: 'silentPrinter',
      value: { mode: 'specified', printerName: alternate.name },
    })
    expect(restored.silentTarget()).toBe(alternate.name)
  })
})
