import type { JobReceipt, JobRepository, StoredJob } from '../../core/queue'

import { openDatabase } from './database'

/** 使用 SQLite 原子保存客户端任务及其执行快照。 */
export function openJobRepository(
  path: string,
): JobRepository & { close(): void } {
  return openDatabase(path, (database) => {
    database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS print_jobs (
        id TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS removed_print_jobs (
        owner TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (owner, idempotency_key)
      ) WITHOUT ROWID;
    `)
    const save = database.prepare(`
      INSERT INTO print_jobs (id, value) VALUES (?, ?)
      ON CONFLICT(id) DO UPDATE SET value = excluded.value
    `)
    const remove = database.prepare('DELETE FROM print_jobs WHERE id = ?')
    const saveRemoved = database.prepare(`
      INSERT INTO removed_print_jobs (owner, idempotency_key, value) VALUES (?, ?, ?)
    `)
    const findRemoved = database.prepare(`
      SELECT value FROM removed_print_jobs WHERE owner = ? AND idempotency_key = ?
    `)
    return {
      close() {
        database.close()
      },
      findRemoved(owner, idempotencyKey) {
        const row = findRemoved.get(owner, idempotencyKey)
        return row ? (JSON.parse(String(row.value)) as JobReceipt) : undefined
      },
      load() {
        const rows = database
          .prepare('SELECT value FROM print_jobs ORDER BY rowid')
          .all()
        return rows.map((row) => {
          const stored = JSON.parse(String(row.value)) as StoredJob
          const idempotencyKey =
            stored.idempotencyKey ?? stored.request?.idempotencyKey
          if (idempotencyKey === undefined) {
            throw new Error('Stored print job lacks its idempotency key')
          }
          return { ...stored, idempotencyKey }
        })
      },
      remove(receipt) {
        database.exec('BEGIN IMMEDIATE')
        try {
          saveRemoved.run(
            receipt.owner,
            receipt.idempotencyKey,
            JSON.stringify(receipt),
          )
          remove.run(receipt.job.id)
          database.exec('COMMIT')
        } catch (error) {
          database.exec('ROLLBACK')
          throw error
        }
      },
      save(stored) {
        save.run(stored.job.id, JSON.stringify(stored))
      },
    }
  })
}
