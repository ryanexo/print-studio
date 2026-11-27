import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import {
  isDesktopThemeMode,
  isLoggingPreferences,
  isPrintPreferences,
} from '@/shared/preferences'

import type { StoredPreferences } from '../../services/preferences'

/** 读取并原子保存桌面用户偏好；保存与文件中的其他字段合并。 */
export function createPreferenceStore(path: string) {
  let cached: StoredPreferences | undefined

  function read(): StoredPreferences | undefined {
    let value: unknown
    try {
      value = JSON.parse(readFileSync(path, 'utf8'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined
      }
      throw error
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Invalid desktop preferences')
    }
    const record = value as Record<string, unknown>
    const stored: StoredPreferences = {}
    if (record.theme !== undefined) {
      if (!isDesktopThemeMode(record.theme)) {
        throw new Error('Invalid desktop preferences')
      }
      stored.theme = record.theme
    }
    if (record.print !== undefined) {
      if (!isPrintPreferences(record.print)) {
        throw new Error('Invalid desktop preferences')
      }
      stored.print = record.print
    }
    if (record.logging !== undefined) {
      if (!isLoggingPreferences(record.logging)) {
        throw new Error('Invalid desktop preferences')
      }
      stored.logging = record.logging
    }
    if (record.trayEnabled !== undefined) {
      if (typeof record.trayEnabled !== 'boolean') {
        throw new Error('Invalid desktop preferences')
      }
      stored.trayEnabled = record.trayEnabled
    }
    return stored
  }

  return {
    load(): StoredPreferences | undefined {
      cached ??= read()
      return cached ? structuredClone(cached) : undefined
    },
    save(patch: StoredPreferences): void {
      const base = cached ?? read()
      const next = { ...base, ...patch }
      mkdirSync(dirname(path), { recursive: true })
      const temporary = `${path}.tmp`
      writeFileSync(temporary, JSON.stringify(next, null, 2), {
        mode: 0o600,
      })
      renameSync(temporary, path)
      cached = next
    },
  }
}
