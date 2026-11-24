import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import type { ConnectionConfig } from '../../shared/contracts'

import {
  DEFAULT_CONNECTION_CONFIG,
  parseConnectionConfig,
} from '../core/config'

/** 读取并原子保存客户端连接配置。 */
export function createConfigStore(path: string) {
  return {
    load(): ConnectionConfig {
      try {
        return parseConnectionConfig(JSON.parse(readFileSync(path, 'utf8')))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return structuredClone(DEFAULT_CONNECTION_CONFIG)
        }
        throw error
      }
    },
    save(config: ConnectionConfig): void {
      const valid = parseConnectionConfig(config)
      mkdirSync(dirname(path), { recursive: true })
      const temporary = `${path}.tmp`
      writeFileSync(temporary, JSON.stringify(valid, null, 2), { mode: 0o600 })
      renameSync(temporary, path)
    },
  }
}
