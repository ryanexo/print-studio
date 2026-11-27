import { createHash, randomBytes } from 'node:crypto'
import { v7 as uuidv7 } from 'uuid'

import { openDatabase } from './database'

/** 持久化的网页授权标识。 */
export interface TrustRecord {
  account: string
  createdAt: number
  id: string
  origin: string
}

/** 连接服务使用的授权存储。 */
export interface TrustStore {
  add(origin: string, account: string): { record: TrustRecord; token: string }
  authenticate(origin: string, token: string): TrustRecord | undefined
  get(id: string): TrustRecord | undefined
  list(): TrustRecord[]
  remove(id: string): void
}

/** 将数据库中的公开授权字段映射为跨层记录。 */
function readRecord(row: Record<string, unknown>): TrustRecord {
  return {
    account: String(row.account),
    createdAt: Number(row.created_at),
    id: String(row.id),
    origin: String(row.origin),
  }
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
      CREATE INDEX IF NOT EXISTS trusted_clients_credentials ON trusted_clients(origin, token_hash);
    `)
    const fields = 'SELECT id, origin, account, created_at FROM trusted_clients'
    const byId = database.prepare(fields + ' WHERE id = ?')
    const byCredentials = database.prepare(
      fields + ' WHERE origin = ? AND token_hash = ?',
    )
    const all = database.prepare(fields)
    return {
      add(origin, account) {
        const token = randomBytes(32).toString('base64url')
        const record: TrustRecord = {
          account,
          createdAt: Date.now(),
          id: uuidv7(),
          origin,
        }
        database
          .prepare('INSERT INTO trusted_clients VALUES (?, ?, ?, ?, ?)')
          .run(
            record.id,
            record.origin,
            record.account,
            record.createdAt,
            createHash('sha256').update(token).digest('hex'),
          )
        return { record, token }
      },
      authenticate(origin, token) {
        const hash = createHash('sha256').update(token).digest('hex')
        const row = byCredentials.get(origin, hash)
        return row && readRecord(row)
      },
      close() {
        database.close()
      },
      get(id) {
        const row = byId.get(id)
        return row && readRecord(row)
      },
      list: () => all.all().map(readRecord),
      remove(id) {
        database.prepare('DELETE FROM trusted_clients WHERE id = ?').run(id)
      },
    }
  })
}
