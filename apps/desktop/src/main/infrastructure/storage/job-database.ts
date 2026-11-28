import BetterSqlite3 from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

import type {
  JobAttemptStatus,
  JobEventType,
  PrintJob,
} from '@/shared/contracts'

/** 当前打印任务数据库的结构版本。 */
export const JOB_SCHEMA_VERSION = 2

/** 快照内容的类别：模板、直接打印内容或业务数据。 */
export type SnapshotKind = 'content' | 'document' | 'input'

/** 打印内容快照。相同类别和内容通过 content_hash 共享一份；大快照只保留产物相对路径。 */
export const printSnapshots = sqliteTable(
  'print_snapshots',
  {
    artifactPath: text('artifact_path'),
    byteSize: integer('byte_size').notNull(),
    content: text('content'),
    contentHash: text('content_hash').notNull(),
    createdAt: integer('created_at').notNull(),
    id: text('id').primaryKey(),
    kind: text('kind').$type<SnapshotKind>().notNull(),
  },
  (table) => [
    uniqueIndex('idx_snapshots_hash').on(table.kind, table.contentHash),
  ],
)

/** 结构化打印任务主表；软删除的行只用于去重。 */
export const printJobs = sqliteTable(
  'print_jobs',
  {
    cancelRequested: integer('cancel_requested', { mode: 'boolean' })
      .notNull()
      .default(false),
    completedAt: integer('completed_at'),
    copies: integer('copies'),
    createdAt: integer('created_at').notNull(),
    currentAttemptId: text('current_attempt_id'),
    dataSnapshotId: text('data_snapshot_id').references(
      () => printSnapshots.id,
      { onDelete: 'set null' },
    ),
    documentName: text('document_name'),
    documentSnapshotId: text('document_snapshot_id').references(
      () => printSnapshots.id,
      { onDelete: 'set null' },
    ),
    error: text('error'),
    format: text('format').$type<'html' | 'pdf' | 'template'>(),
    id: text('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull(),
    owner: text('owner').notNull(),
    paused: integer('paused', { mode: 'boolean' }).notNull().default(false),
    previousJobId: text('previous_job_id'),
    printerName: text('printer_name').notNull(),
    printOptions: text('print_options'),
    removedAt: integer('removed_at'),
    requestDigest: text('request_digest').notNull(),
    sequence: integer('sequence').notNull(),
    source: text('source').notNull(),
    startedAt: integer('started_at'),
    status: text('status').$type<PrintJob['status']>().notNull(),
    totalPages: integer('total_pages'),
    updatedAt: integer('updated_at').notNull(),
    warnings: text('warnings').notNull().default('[]'),
  },
  (table) => [
    uniqueIndex('idx_jobs_owner_idempotency').on(
      table.owner,
      table.idempotencyKey,
    ),
    index('idx_jobs_active').on(table.removedAt, table.createdAt),
    index('idx_jobs_statistics').on(table.createdAt, table.printerName),
  ],
)

/** 每次执行任务产生的一条尝试记录。 */
export const printAttempts = sqliteTable(
  'print_attempts',
  {
    artifactPath: text('artifact_path'),
    attemptNumber: integer('attempt_number').notNull(),
    copies: integer('copies').notNull(),
    durationMs: integer('duration_ms'),
    error: text('error'),
    finishedAt: integer('finished_at'),
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => printJobs.id, { onDelete: 'cascade' }),
    pages: integer('pages'),
    previewingAt: integer('previewing_at'),
    printerName: text('printer_name').notNull(),
    startedAt: integer('started_at').notNull(),
    status: text('status').$type<JobAttemptStatus>().notNull(),
    submittingAt: integer('submitting_at'),
    warnings: text('warnings').notNull().default('[]'),
  },
  (table) => [
    uniqueIndex('idx_attempts_job_number').on(table.jobId, table.attemptNumber),
  ],
)

/** 任务状态变化和操作审计。 */
export const jobEvents = sqliteTable(
  'job_events',
  {
    actor: text('actor').notNull(),
    attemptId: text('attempt_id').references(() => printAttempts.id, {
      onDelete: 'set null',
    }),
    detail: text('detail'),
    eventType: text('event_type').$type<JobEventType>().notNull(),
    id: integer('id').primaryKey({ autoIncrement: true }),
    jobId: text('job_id')
      .notNull()
      .references(() => printJobs.id, { onDelete: 'cascade' }),
    timestamp: integer('timestamp').notNull(),
  },
  (table) => [index('idx_events_job').on(table.jobId, table.id)],
)

const schema = { jobEvents, printAttempts, printJobs, printSnapshots }

/** Drizzle 数据库实例。 */
export type JobDatabase = ReturnType<typeof drizzle<typeof schema>>

/** 打开并初始化打印任务数据库。 */
export function createJobDatabase(path: string): {
  close(): void
  db: JobDatabase
  sqlite: BetterSqlite3.Database
} {
  mkdirSync(dirname(path), { recursive: true })
  const sqlite = new BetterSqlite3(path)
  try {
    initializeJobDatabase(sqlite)
    return {
      close: () => sqlite.close(),
      db: drizzle(sqlite, { schema }),
      sqlite,
    }
  } catch (error) {
    sqlite.close()
    throw error
  }
}

/** 版本 1 仅存在于未发布的开发构建中，升级时直接重建。 */
const LEGACY_TABLES = [
  'job_events',
  'print_attempts',
  'print_jobs',
  'data_snapshots',
  'template_snapshots',
]

/** 设置 SQLite 可靠性参数并创建当前版本的表和索引。 */
export function initializeJobDatabase(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = FULL')
  sqlite.pragma('foreign_keys = ON')
  const version = Number(sqlite.pragma('user_version', { simple: true }))
  if (version > JOB_SCHEMA_VERSION) {
    throw new Error(`Unsupported print job schema version: ${version}`)
  }
  if (version === JOB_SCHEMA_VERSION) {
    return
  }
  sqlite.transaction(() => {
    for (const table of LEGACY_TABLES) {
      sqlite.exec(`DROP TABLE IF EXISTS ${table}`)
    }
    sqlite.exec('DROP TABLE IF EXISTS schema_meta')
    sqlite.exec(SCHEMA_SQL)
    sqlite.pragma(`user_version = ${JOB_SCHEMA_VERSION}`)
  })()
}

/** 与上方 Drizzle 表定义一致的建表语句。 */
const SCHEMA_SQL = `
  CREATE TABLE print_snapshots (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    content TEXT,
    artifact_path TEXT,
    byte_size INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX idx_snapshots_hash
    ON print_snapshots (kind, content_hash);

  CREATE TABLE print_jobs (
    id TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    source TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_digest TEXT NOT NULL,
    status TEXT NOT NULL,
    printer_name TEXT NOT NULL,
    document_name TEXT,
    format TEXT,
    copies INTEGER,
    total_pages INTEGER,
    print_options TEXT,
    paused INTEGER NOT NULL DEFAULT 0,
    previous_job_id TEXT,
    warnings TEXT NOT NULL DEFAULT '[]',
    document_snapshot_id TEXT REFERENCES print_snapshots(id) ON DELETE SET NULL,
    data_snapshot_id TEXT REFERENCES print_snapshots(id) ON DELETE SET NULL,
    current_attempt_id TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    started_at INTEGER,
    completed_at INTEGER,
    removed_at INTEGER,
    sequence INTEGER NOT NULL,
    error TEXT,
    cancel_requested INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX idx_jobs_owner_idempotency
    ON print_jobs (owner, idempotency_key);
  CREATE INDEX idx_jobs_active ON print_jobs (removed_at, created_at);
  CREATE INDEX idx_jobs_statistics
    ON print_jobs (created_at, printer_name);

  CREATE TABLE print_attempts (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES print_jobs(id) ON DELETE CASCADE,
    attempt_number INTEGER NOT NULL,
    status TEXT NOT NULL,
    printer_name TEXT NOT NULL,
    copies INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    previewing_at INTEGER,
    submitting_at INTEGER,
    finished_at INTEGER,
    duration_ms INTEGER,
    error TEXT,
    warnings TEXT NOT NULL DEFAULT '[]',
    pages INTEGER,
    artifact_path TEXT
  );
  CREATE UNIQUE INDEX idx_attempts_job_number
    ON print_attempts (job_id, attempt_number);

  CREATE TABLE job_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id TEXT NOT NULL REFERENCES print_jobs(id) ON DELETE CASCADE,
    attempt_id TEXT REFERENCES print_attempts(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    detail TEXT,
    actor TEXT NOT NULL
  );
  CREATE INDEX idx_events_job ON job_events (job_id, id);
`
