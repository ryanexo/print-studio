import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { v7 as uuidv7 } from 'uuid'

import type {
  ExportFormat,
  ExportJob,
  ExportPayload,
  Owner,
  QueuedJob,
  SaasStore,
  StoredDocument,
  Template,
  TemplateSummary,
  Workspace,
} from '../domain/types.ts'

const SESSION_DURATION = 7 * 24 * 60 * 60 * 1000

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

function passwordDigest(password: string, salt: string) {
  return scryptSync(password, salt, 64)
}

function parseRecord(
  row: Record<string, import('node:sqlite').SQLOutputValue> | undefined,
) {
  if (!row) {
    return null
  }
  return { ...row, document: JSON.parse(String(row.document)) }
}

export function openDatabase(path: string): SaasStore {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true })
  }
  const database = new DatabaseSync(path)
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, login TEXT NOT NULL,
      salt TEXT NOT NULL, password_hash TEXT NOT NULL,
      UNIQUE (tenant_id, login)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      tenant_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
      revision INTEGER NOT NULL, document TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (tenant_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS templates (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
      revision INTEGER NOT NULL, name TEXT NOT NULL, document TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS templates_owner ON templates (tenant_id, user_id, updated_at);
    CREATE TABLE IF NOT EXISTS preferences (
      tenant_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL,
      value TEXT NOT NULL, PRIMARY KEY (tenant_id, user_id, key)
    );
    CREATE TABLE IF NOT EXISTS export_jobs (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL, format TEXT NOT NULL, payload TEXT NOT NULL,
      result BLOB, warnings TEXT, error TEXT, created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS export_jobs_owner ON export_jobs (tenant_id, user_id, created_at);
  `)

  function createUser(tenant: string, login: string, password: string) {
    if (!tenant.trim() || !login.trim() || password.length < 12) {
      throw new Error(
        'Tenant, login, and a password of at least 12 characters are required',
      )
    }
    const salt = randomBytes(32).toString('hex')
    const hash = passwordDigest(password, salt).toString('hex')
    database
      .prepare(
        'INSERT INTO users (id, tenant_id, login, salt, password_hash) VALUES (?, ?, ?, ?, ?)',
      )
      .run(uuidv7(), tenant.trim(), login.trim().toLowerCase(), salt, hash)
  }

  function authenticate(tenant: string, login: string, password: string) {
    const user = database
      .prepare('SELECT * FROM users WHERE tenant_id = ? AND login = ?')
      .get(tenant, login.toLowerCase()) as
      undefined | { id: string; password_hash: string; salt: string }
    const salt = user?.salt ?? '0'.repeat(64)
    const expected = user
      ? Buffer.from(user.password_hash, 'hex')
      : Buffer.alloc(64)
    const actual = passwordDigest(password, salt)
    if (!timingSafeEqual(actual, expected) || !user) {
      return null
    }
    const token = randomBytes(32).toString('base64url')
    database
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
      )
      .run(hashToken(token), user.id, Date.now() + SESSION_DURATION)
    return token
  }

  function session(token: string): null | Owner {
    if (!token || token.length > 256) {
      return null
    }
    return (
      (database
        .prepare(
          `SELECT users.id AS userId, users.tenant_id AS tenantId, users.login
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
        )
        .get(hashToken(token), Date.now()) as unknown as Owner | undefined) ??
      null
    )
  }

  function logout(token: string) {
    if (token) {
      database
        .prepare('DELETE FROM sessions WHERE token_hash = ?')
        .run(hashToken(token))
    }
  }

  function getWorkspace(owner: Owner): null | Workspace {
    return parseRecord(
      database
        .prepare(
          `SELECT revision, document, updated_at AS updatedAt FROM workspaces
      WHERE tenant_id = ? AND user_id = ?`,
        )
        .get(owner.tenantId, owner.userId),
    ) as null | Workspace
  }

  function saveWorkspace(
    owner: Owner,
    revision: number,
    document: StoredDocument,
  ) {
    const now = Date.now()
    const serialized = JSON.stringify(document)
    if (revision === 0) {
      const result = database
        .prepare(
          `INSERT INTO workspaces (tenant_id, user_id, revision, document, updated_at)
        VALUES (?, ?, 1, ?, ?) ON CONFLICT DO NOTHING`,
        )
        .run(owner.tenantId, owner.userId, serialized, now)
      return result.changes ? { revision: 1, updatedAt: now } : null
    }
    const result = database
      .prepare(
        `UPDATE workspaces SET revision = revision + 1, document = ?, updated_at = ?
      WHERE tenant_id = ? AND user_id = ? AND revision = ?`,
      )
      .run(serialized, now, owner.tenantId, owner.userId, revision)
    return result.changes ? { revision: revision + 1, updatedAt: now } : null
  }

  function listTemplates(owner: Owner): TemplateSummary[] {
    return database
      .prepare(
        `SELECT id, name, revision, created_at AS createdAt, updated_at AS updatedAt
      FROM templates WHERE tenant_id = ? AND user_id = ? ORDER BY updated_at DESC`,
      )
      .all(owner.tenantId, owner.userId) as unknown as TemplateSummary[]
  }

  function getPreferences(owner: Owner): Record<string, string> {
    const rows = database
      .prepare(
        'SELECT key, value FROM preferences WHERE tenant_id = ? AND user_id = ?',
      )
      .all(owner.tenantId, owner.userId)
    return Object.fromEntries(
      rows.map((row) => [String(row.key), String(row.value)]),
    )
  }

  function setPreference(owner: Owner, key: string, value: string) {
    database
      .prepare(
        `INSERT INTO preferences (tenant_id, user_id, key, value) VALUES (?, ?, ?, ?)
      ON CONFLICT (tenant_id, user_id, key) DO UPDATE SET value = excluded.value`,
      )
      .run(owner.tenantId, owner.userId, key, value)
  }

  function getTemplate(owner: Owner, id: string): null | Template {
    return parseRecord(
      database
        .prepare(
          `SELECT id, name, revision, document, created_at AS createdAt, updated_at AS updatedAt
      FROM templates WHERE tenant_id = ? AND user_id = ? AND id = ?`,
        )
        .get(owner.tenantId, owner.userId, id),
    ) as null | Template
  }

  function createTemplate(owner: Owner, document: StoredDocument) {
    const id = uuidv7()
    const now = Date.now()
    database
      .prepare(
        `INSERT INTO templates (id, tenant_id, user_id, revision, name, document, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
      )
      .run(
        id,
        owner.tenantId,
        owner.userId,
        document.name,
        JSON.stringify(document),
        now,
        now,
      )
    return getTemplate(owner, id)
  }

  function updateTemplate(
    owner: Owner,
    id: string,
    revision: number,
    document: StoredDocument,
  ) {
    const result = database
      .prepare(
        `UPDATE templates SET revision = revision + 1, name = ?, document = ?, updated_at = ?
      WHERE tenant_id = ? AND user_id = ? AND id = ? AND revision = ?`,
      )
      .run(
        document.name,
        JSON.stringify(document),
        Date.now(),
        owner.tenantId,
        owner.userId,
        id,
        revision,
      )
    return result.changes ? getTemplate(owner, id) : null
  }

  function deleteTemplate(owner: Owner, id: string, revision: number) {
    const result = database
      .prepare(
        'DELETE FROM templates WHERE tenant_id = ? AND user_id = ? AND id = ? AND revision = ?',
      )
      .run(owner.tenantId, owner.userId, id, revision)
    return Boolean(result.changes)
  }

  function createJob(
    owner: Owner,
    format: ExportFormat,
    payload: ExportPayload,
    lifetime: number,
  ) {
    const id = uuidv7()
    const now = Date.now()
    database
      .prepare(
        `INSERT INTO export_jobs (id, tenant_id, user_id, status, format, payload, created_at, updated_at, expires_at)
      VALUES (?, ?, ?, 'queued', ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        owner.tenantId,
        owner.userId,
        format,
        JSON.stringify(payload),
        now,
        now,
        now + lifetime,
      )
    return getJob(owner, id)
  }

  function getJob(owner: Owner, id: string): ExportJob | null {
    const row = database
      .prepare(
        `SELECT id, status, format, warnings, error, created_at AS createdAt,
      updated_at AS updatedAt, expires_at AS expiresAt FROM export_jobs
      WHERE tenant_id = ? AND user_id = ? AND id = ? AND expires_at > ?`,
      )
      .get(owner.tenantId, owner.userId, id, Date.now())
    if (!row) {
      return null
    }
    return {
      ...row,
      warnings: row.warnings ? JSON.parse(String(row.warnings)) : [],
    } as unknown as ExportJob
  }

  function getJobResult(
    owner: Owner,
    id: string,
  ): null | { format: ExportFormat; result: Uint8Array } {
    return (
      (database
        .prepare(
          `SELECT format, result FROM export_jobs
      WHERE tenant_id = ? AND user_id = ? AND id = ? AND status = 'completed' AND expires_at > ?`,
        )
        .get(owner.tenantId, owner.userId, id, Date.now()) as unknown as
        undefined | { format: ExportFormat; result: Uint8Array }) ?? null
    )
  }

  function cancelJob(owner: Owner, id: string) {
    const result = database
      .prepare(
        `UPDATE export_jobs SET status = 'cancelled', payload = '', result = NULL, updated_at = ?
      WHERE tenant_id = ? AND user_id = ? AND id = ? AND status IN ('queued', 'running')`,
      )
      .run(Date.now(), owner.tenantId, owner.userId, id)
    return Boolean(result.changes)
  }

  function nextJob(): null | QueuedJob {
    return (
      (database
        .prepare(
          `SELECT id, format, payload FROM export_jobs
      WHERE status = 'queued' AND expires_at > ? ORDER BY created_at LIMIT 1`,
        )
        .get(Date.now()) as unknown as QueuedJob | undefined) ?? null
    )
  }

  function startJob(id: string) {
    return Boolean(
      database
        .prepare(
          "UPDATE export_jobs SET status = 'running', updated_at = ? WHERE id = ? AND status = 'queued'",
        )
        .run(Date.now(), id).changes,
    )
  }

  function finishJob(id: string, result: Uint8Array, warnings: unknown[]) {
    database
      .prepare(
        `UPDATE export_jobs SET status = 'completed', result = ?, warnings = ?, payload = '', updated_at = ?
      WHERE id = ? AND status = 'running'`,
      )
      .run(result, JSON.stringify(warnings), Date.now(), id)
  }

  function failJob(id: string, message: string) {
    database
      .prepare(
        `UPDATE export_jobs SET status = 'failed', error = ?, payload = '', updated_at = ?
      WHERE id = ? AND status = 'running'`,
      )
      .run(message, Date.now(), id)
  }

  function cleanup() {
    database
      .prepare('DELETE FROM sessions WHERE expires_at <= ?')
      .run(Date.now())
    database
      .prepare('DELETE FROM export_jobs WHERE expires_at <= ?')
      .run(Date.now())
  }

  function recoverJobs() {
    database
      .prepare(
        "UPDATE export_jobs SET status = 'queued' WHERE status = 'running'",
      )
      .run()
  }

  function failPendingJobs() {
    database
      .prepare(
        `UPDATE export_jobs SET status = 'failed', error = 'Server export is disabled',
      payload = '', updated_at = ? WHERE status IN ('queued', 'running')`,
      )
      .run(Date.now())
  }

  return {
    authenticate,
    cancelJob,
    cleanup,
    close: () => database.close(),
    createJob,
    createTemplate,
    createUser,
    deleteTemplate,
    failJob,
    failPendingJobs,
    finishJob,
    getJob,
    getJobResult,
    getPreferences,
    getTemplate,
    getWorkspace,
    listTemplates,
    logout,
    nextJob,
    recoverJobs,
    saveWorkspace,
    session,
    setPreference,
    startJob,
    updateTemplate,
  }
}
