import type { TrustRecord, TrustStore } from '@printstack/print-protocol/server'

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'

import { openDatabase } from './database'

/** 网页信任记录在本地额外保存令牌摘要。 */
interface StoredTrust extends TrustRecord {
  tokenHash: string
}

/** 使用 SQLite 保存可撤销的网页来源信任。 */
export function openTrustStore(path: string): TrustStore & { close(): void } {
  return openDatabase(path, (database) => {
    database.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS trusted_clients (
        id TEXT PRIMARY KEY, origin TEXT NOT NULL, account TEXT NOT NULL,
        created_at INTEGER NOT NULL, token_hash TEXT NOT NULL
      );
    `)
    const list = (): StoredTrust[] => {
      return database
        .prepare(
          'SELECT id, origin, account, created_at, token_hash FROM trusted_clients',
        )
        .all()
        .map((row) => {
          return {
            account: String(row.account),
            createdAt: Number(row.created_at),
            id: String(row.id),
            origin: String(row.origin),
            tokenHash: String(row.token_hash),
          }
        })
    }
    return {
      add(origin, account) {
        const token = randomBytes(32).toString('base64url')
        const record: StoredTrust = {
          account,
          createdAt: Date.now(),
          id: uuidv7(),
          origin,
          tokenHash: createHash('sha256').update(token).digest('hex'),
        }
        database
          .prepare('INSERT INTO trusted_clients VALUES (?, ?, ?, ?, ?)')
          .run(
            record.id,
            record.origin,
            record.account,
            record.createdAt,
            record.tokenHash,
          )
        return { record, token }
      },
      authenticate(origin, token) {
        const hash = createHash('sha256').update(token).digest()
        return list().find((record) => {
          return (
            record.origin === origin &&
            timingSafeEqual(hash, Buffer.from(record.tokenHash, 'hex'))
          )
        })
      },
      close() {
        database.close()
      },
      list,
      remove(id) {
        database.prepare('DELETE FROM trusted_clients WHERE id = ?').run(id)
      },
    }
  })
}
