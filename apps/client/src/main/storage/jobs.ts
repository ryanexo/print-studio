import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import type { JobRepository, StoredJob } from '../core/queue'

/** 使用 SQLite 原子保存客户端任务及其执行快照。 */
export function openJobRepository(
  path: string,
): JobRepository & { close(): void } {
  mkdirSync(dirname(path), { recursive: true })
  const database = new DatabaseSync(path)
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS print_jobs (
      id TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `)
  const save = database.prepare(`
    INSERT INTO print_jobs (id, value) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET value = excluded.value
  `)
  const remove = database.prepare('DELETE FROM print_jobs WHERE id = ?')
  return {
    close() {
      database.close()
    },
    load() {
      const rows = database
        .prepare('SELECT value FROM print_jobs ORDER BY rowid')
        .all()
      return rows.map((row) => JSON.parse(String(row.value)) as StoredJob)
    },
    remove(id) {
      remove.run(id)
    },
    save(stored) {
      save.run(stored.job.id, JSON.stringify(stored))
    },
  }
}
