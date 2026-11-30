import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type {
  SettingsRepository,
  SettingsStore,
  StoredPrinterSettings,
} from '../../core/settings'

import { isPrinterName, isSilentPrinterPolicy } from '../../../shared/preferences'
import {
  DEFAULT_CONNECTION_CONFIG,
  parseConnectionConfig,
} from '../../core/config'
import { storageNames } from './data-layout'
import { openDatabase } from './database'
import { parseStoredPreferences } from './preferences'

/** 读取旧版配置，文件缺失时使用该分组的初始值。 */
function readLegacy(path: string, fallback: unknown): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return fallback
    }
    throw error
  }
}

/** 校验数据库中的打印机设置和最近使用记录。 */
function parsePrinterSettings(value: unknown): StoredPrinterSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('无效的打印机设置')
  }
  const { defaultPrinter, lastPrinter, silentPrinter } = value as Record<
    string,
    unknown
  >
  if (
    (defaultPrinter !== undefined &&
      defaultPrinter !== null &&
      !isPrinterName(defaultPrinter)) ||
    (lastPrinter !== undefined && !isPrinterName(lastPrinter)) ||
    (silentPrinter !== undefined && !isSilentPrinterPolicy(silentPrinter))
  ) {
    throw new Error('无效的打印机设置')
  }
  return { defaultPrinter, lastPrinter, silentPrinter }
}

/** 打开独立设置表，并将旧版配置作为一次性事务导入。 */
export function openSettingsStore(
  storageDirectory: string,
  legacyDirectory = storageDirectory,
): SettingsStore {
  return openDatabase(
    join(storageDirectory, storageNames.settings),
    (database) => {
      database.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL
      );
    `)
      const read = database.prepare('SELECT value FROM settings WHERE key = ?')
      const write = database.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value
    `)

      if (!read.get('legacy-imported')) {
        const preferences = parseStoredPreferences(
          readLegacy(join(legacyDirectory, 'preferences.json'), {}),
        )
        const connection = parseConnectionConfig(
          readLegacy(
            join(legacyDirectory, 'connection.json'),
            DEFAULT_CONNECTION_CONFIG,
          ),
        )
        database.exec('BEGIN')
        try {
          write.run('preferences', JSON.stringify(preferences))
          write.run('connection', JSON.stringify(connection))
          write.run('legacy-imported', 'true')
          database.exec('COMMIT')
        } catch (error) {
          try {
            database.exec('ROLLBACK')
          } catch (rollbackError) {
            throw new AggregateError(
              [error, rollbackError],
              '导入旧设置及回滚失败',
              { cause: rollbackError },
            )
          }
          throw error
        }
      }

      /** 为设置分组提供独立的读写接口。 */
      function repository<T>(
        key: string,
        parse: (value: unknown) => T,
        fallback: T,
      ): SettingsRepository<T> {
        return {
          load() {
            const row = read.get(key)
            return row
              ? parse(JSON.parse(String(row.value)))
              : structuredClone(fallback)
          },
          save(value) {
            write.run(key, JSON.stringify(parse(value)))
          },
        }
      }

      const preferences = repository('preferences', parseStoredPreferences, {})
      return {
        close: () => database.close(),
        connection: repository(
          'connection',
          parseConnectionConfig,
          DEFAULT_CONNECTION_CONFIG,
        ),
        preferences: {
          load: preferences.load,
          save: (patch) =>
            preferences.save({ ...preferences.load(), ...patch }),
        },
        printers: repository('printers', parsePrinterSettings, {}),
      }
    },
  )
}
