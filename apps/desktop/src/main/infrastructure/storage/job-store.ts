import type { SQL } from 'drizzle-orm'

import { parsePrintRequest } from '@printstack/print-client/contracts'
import {
  and,
  asc,
  avg,
  count,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  max,
  sql,
} from 'drizzle-orm'
import stringify from 'fast-json-stable-stringify'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'

import type {
  DesktopJobAttempt,
  DesktopJobEvent,
  DesktopJobStatistics,
  JobStatisticsCounts,
  JobStatisticsGroup,
} from '@/shared/contracts'

import type {
  AttemptChange,
  JobEventInput,
  JobRecord,
  JobStore,
} from '../../core/job-model'
import type { JobDatabase, SnapshotKind } from './job-database'

import { isTerminalJobStatus } from '../../core/job-model'
import { artifactPaths, createArtifactStore } from './artifact-store'
import { storageNames } from './data-layout'
import {
  createJobDatabase,
  jobEvents,
  printAttempts,
  printJobs,
  printSnapshots,
} from './job-database'

/** 超过该字节数的快照外置到产物目录。 */
export const INLINE_SNAPSHOT_BYTES = 1024 * 1024

/** 打开结构化任务存储的选项。 */
export interface JobStoreOptions {
  /** 产物目录；默认为数据库同级的 `artifacts/`。 */
  artifactRoot?: string
  /** 内联快照的字节上限，默认 {@link INLINE_SNAPSHOT_BYTES}。 */
  inlineSnapshotBytes?: number
  /** 数据库已提交但产物文件清理失败时的报告入口。 */
  onError?: (error: unknown) => void
}

type JobRow = typeof printJobs.$inferSelect
/** 事务内的查询句柄。 */
type JobTransaction = Parameters<Parameters<JobDatabase['transaction']>[0]>[0]
type JobValues = Omit<
  typeof printJobs.$inferInsert,
  'dataSnapshotId' | 'documentSnapshotId' | 'removedAt'
>

/** 待写入的快照；`artifactPath` 仅在需要外置时存在。 */
interface SnapshotDraft {
  artifactPath?: string
  byteSize: number
  content: string
  hash: string
  id: string
  kind: SnapshotKind
}

/** 基于 Drizzle 与 better-sqlite3 的打印任务存储。 */
export function openJobStore(
  path: string,
  options: JobStoreOptions = {},
): JobStore {
  const artifacts = createArtifactStore(
    options.artifactRoot ?? join(dirname(path), storageNames.artifacts),
  )
  const inlineBytes = options.inlineSnapshotBytes ?? INLINE_SNAPSHOT_BYTES
  const onError = options.onError ?? console.error
  const database = createJobDatabase(path)
  const { db } = database

  /** 数据库提交后清理文件；失败只报告，不影响已提交的记录。 */
  function discardFiles(paths: Iterable<string>): void {
    for (const relativePath of paths) {
      try {
        artifacts.remove(relativePath)
      } catch (error) {
        onError(error)
      }
    }
  }

  function draftSnapshot(kind: SnapshotKind, value: unknown): SnapshotDraft {
    const content = stringify(value)
    const hash = createHash('sha256').update(content).digest('hex')
    const byteSize = Buffer.byteLength(content)
    return {
      byteSize,
      content,
      hash,
      id: `${kind}-${hash}`,
      kind,
      ...(byteSize > inlineBytes
        ? { artifactPath: artifactPaths.snapshot(kind, hash) }
        : {}),
    }
  }

  /** 解除任务的内容引用，删除不再被任何任务引用的快照，返回待删除的文件。 */
  function detachContent(tx: JobTransaction, row: JobRow): string[] {
    const snapshotIds = [row.documentSnapshotId, row.dataSnapshotId].filter(
      (id): id is string => id !== null,
    )
    tx.update(printJobs)
      .set({ dataSnapshotId: null, documentSnapshotId: null })
      .where(eq(printJobs.id, row.id))
      .run()
    tx.update(printAttempts)
      .set({ artifactPath: null })
      .where(eq(printAttempts.jobId, row.id))
      .run()
    if (!snapshotIds.length) {
      return []
    }
    const orphans = tx
      .select({
        artifactPath: printSnapshots.artifactPath,
        id: printSnapshots.id,
      })
      .from(printSnapshots)
      .where(
        and(
          inArray(printSnapshots.id, snapshotIds),
          sql`NOT EXISTS (SELECT 1 FROM ${printJobs} WHERE ${printJobs.documentSnapshotId} = ${printSnapshots.id} OR ${printJobs.dataSnapshotId} = ${printSnapshots.id})`,
        ),
      )
      .all()
    if (orphans.length) {
      tx.delete(printSnapshots)
        .where(
          inArray(
            printSnapshots.id,
            orphans.map((orphan) => orphan.id),
          ),
        )
        .run()
    }
    return orphans.flatMap((orphan) =>
      orphan.artifactPath ? [orphan.artifactPath] : [],
    )
  }

  /** 在任务事务中移除内容后，清理任务产物目录和孤立快照文件。 */
  function releaseContent(
    jobId: string,
    write: (tx: JobTransaction, row: JobRow) => void,
  ): void {
    const files = db.transaction((tx) => {
      const row = tx
        .select()
        .from(printJobs)
        .where(eq(printJobs.id, jobId))
        .get()
      if (!row) {
        return []
      }
      write(tx, row)
      return detachContent(tx, row)
    })
    try {
      artifacts.removeJob(jobId)
    } catch (error) {
      onError(error)
    }
    discardFiles(files)
  }

  function readSnapshot(id: null | string): unknown {
    if (id === null) {
      return undefined
    }
    const row = db
      .select()
      .from(printSnapshots)
      .where(eq(printSnapshots.id, id))
      .get()
    if (!row) {
      return undefined
    }
    const content =
      row.content ??
      (row.artifactPath
        ? artifacts.read(row.artifactPath)?.toString('utf8')
        : undefined)
    return content === undefined ? undefined : parseJson(content)
  }

  return {
    close() {
      database.close()
    },
    create(record, request, event) {
      const body = request.document
        ? draftSnapshot('document', request.document)
        : draftSnapshot('content', request.content)
      const data = draftSnapshot('input', request.input)
      const snapshots = [body, data]
      const existing = new Set(
        db
          .select({ id: printSnapshots.id })
          .from(printSnapshots)
          .where(
            inArray(
              printSnapshots.id,
              snapshots.map((entry) => entry.id),
            ),
          )
          .all()
          .map((row) => row.id),
      )
      const created = snapshots.filter((entry) => !existing.has(entry.id))
      const written: string[] = []
      try {
        for (const snapshot of created) {
          if (snapshot.artifactPath) {
            artifacts.write(
              snapshot.artifactPath,
              Buffer.from(snapshot.content),
            )
            written.push(snapshot.artifactPath)
          }
        }
        db.transaction((tx) => {
          for (const snapshot of created) {
            tx.insert(printSnapshots)
              .values({
                artifactPath: snapshot.artifactPath ?? null,
                byteSize: snapshot.byteSize,
                content: snapshot.artifactPath ? null : snapshot.content,
                contentHash: snapshot.hash,
                createdAt: record.job.createdAt,
                id: snapshot.id,
                kind: snapshot.kind,
              })
              .run()
          }
          tx.insert(printJobs)
            .values({
              ...jobValues(record),
              dataSnapshotId: data.id,
              documentSnapshotId: body.id,
            })
            .run()
          insertEvent(tx, record, event)
        })
      } catch (error) {
        discardFiles(written)
        throw error
      }
    },
    findRemoved(owner, idempotencyKey) {
      const row = db
        .select()
        .from(printJobs)
        .where(
          and(
            eq(printJobs.owner, owner),
            eq(printJobs.idempotencyKey, idempotencyKey),
            isNotNull(printJobs.removedAt),
          ),
        )
        .get()
      if (!row) {
        return undefined
      }
      const { idempotencyKey: key, job, requestDigest } = decodeRecord(row)
      return { idempotencyKey: key, job, owner: row.owner, requestDigest }
    },
    getStatistics(query = {}) {
      const conditions: SQL[] = [isNull(printJobs.removedAt)]
      if (query.printerName !== undefined) {
        conditions.push(eq(printJobs.printerName, query.printerName))
      }
      if (query.startTime !== undefined) {
        conditions.push(gte(printJobs.createdAt, query.startTime))
      }
      if (query.endTime !== undefined) {
        conditions.push(lte(printJobs.createdAt, query.endTime))
      }
      const where = and(...conditions)
      const totals = db
        .select(countColumns())
        .from(printJobs)
        .where(where)
        .get()
      const duration = db
        .select({ value: avg(printAttempts.durationMs) })
        .from(printAttempts)
        .innerJoin(printJobs, eq(printAttempts.jobId, printJobs.id))
        .where(and(where, isNotNull(printAttempts.durationMs)))
        .get()
      const result: DesktopJobStatistics = decodeCounts(totals)
      if (duration?.value !== null && duration?.value !== undefined) {
        result.averageDurationMs = Number(duration.value)
      }
      if (query.groupBy) {
        const key = groupKey(query.groupBy)
        result.groups = db
          .select({ ...countColumns(), key })
          .from(printJobs)
          .where(where)
          .groupBy(key)
          .orderBy(asc(key))
          .all()
          .map((row) => {
            return { ...decodeCounts(row), key: row.key }
          })
      }
      return result
    },
    latestArtifacts(jobIds) {
      if (jobIds.length === 0) {
        return new Set()
      }
      const rows = db
        .select({
          artifactPath: printAttempts.artifactPath,
          attemptNumber: printAttempts.attemptNumber,
          jobId: printAttempts.jobId,
        })
        .from(printAttempts)
        .where(inArray(printAttempts.jobId, [...jobIds]))
        .all()
      const latest = new Map<
        string,
        { artifactPath: null | string; attemptNumber: number }
      >()
      for (const row of rows) {
        const current = latest.get(row.jobId)
        if (!current || row.attemptNumber > current.attemptNumber) {
          latest.set(row.jobId, {
            artifactPath: row.artifactPath,
            attemptNumber: row.attemptNumber,
          })
        }
      }
      const result = new Set<string>()
      for (const [jobId, attempt] of latest) {
        if (attempt.artifactPath !== null) {
          result.add(jobId)
        }
      }
      return result
    },
    listAttempts(jobId) {
      return db
        .select()
        .from(printAttempts)
        .where(eq(printAttempts.jobId, jobId))
        .orderBy(asc(printAttempts.attemptNumber))
        .all()
        .map(decodeAttempt)
    },
    listEvents(jobId) {
      return db
        .select()
        .from(jobEvents)
        .where(eq(jobEvents.jobId, jobId))
        .orderBy(asc(jobEvents.id))
        .all()
        .map(decodeEvent)
    },
    load() {
      return db
        .select()
        .from(printJobs)
        .where(isNull(printJobs.removedAt))
        .orderBy(asc(printJobs.createdAt), asc(printJobs.id))
        .all()
        .map(decodeRecord)
    },
    loadArtifact(jobId, attemptId) {
      const row = db
        .select({ artifactPath: printAttempts.artifactPath })
        .from(printAttempts)
        .where(
          and(eq(printAttempts.id, attemptId), eq(printAttempts.jobId, jobId)),
        )
        .get()
      if (!row?.artifactPath) {
        return null
      }
      return artifacts.read(row.artifactPath)
    },
    loadRequest(jobId) {
      const row = db
        .select()
        .from(printJobs)
        .where(and(eq(printJobs.id, jobId), isNull(printJobs.removedAt)))
        .get()
      if (!row?.documentSnapshotId || !row.dataSnapshotId) {
        return null
      }
      const body = readSnapshot(row.documentSnapshotId)
      const input = readSnapshot(row.dataSnapshotId)
      if (body === undefined || input === undefined) {
        return null
      }
      const options = parseJson(row.printOptions)
      try {
        // 快照来自本地文件，恢复时仍按请求契约校验。
        return parsePrintRequest({
          copies: row.copies ?? 1,
          idempotencyKey: row.idempotencyKey,
          input,
          printerName: row.printerName,
          [row.documentSnapshotId.startsWith('content-')
            ? 'content'
            : 'document']: body,
          ...(options === undefined ? {} : { options }),
        })
      } catch (error) {
        onError(error)
        return null
      }
    },
    pruneContent(jobId) {
      releaseContent(jobId, () => {})
    },
    remove(jobId) {
      releaseContent(jobId, (tx, row) => {
        tx.delete(jobEvents).where(eq(jobEvents.jobId, row.id)).run()
        tx.delete(printAttempts).where(eq(printAttempts.jobId, row.id)).run()
        tx.update(printJobs)
          .set({
            copies: null,
            currentAttemptId: null,
            documentName: null,
            format: null,
            previousJobId: null,
            printOptions: null,
            queuePosition: null,
            removedAt: Date.now(),
            startedAt: null,
            totalPages: null,
          })
          .where(eq(printJobs.id, row.id))
          .run()
      })
    },
    reorder(orderedIds) {
      if (orderedIds.length === 0) {
        return
      }
      db.transaction((tx) => {
        orderedIds.forEach((id, index) => {
          tx.update(printJobs)
            .set({ queuePosition: index + 1 })
            .where(and(eq(printJobs.id, id), isNull(printJobs.removedAt)))
            .run()
        })
      })
    },
    saveArtifact(attemptId, content, format) {
      const attempt = db
        .select({ jobId: printAttempts.jobId })
        .from(printAttempts)
        .where(eq(printAttempts.id, attemptId))
        .get()
      if (!attempt) {
        throw new Error('Print attempt does not exist')
      }
      const relativePath = artifacts.write(
        artifactPaths.attempt(attempt.jobId, attemptId, format),
        content,
      )
      try {
        db.update(printAttempts)
          .set({ artifactPath: relativePath })
          .where(eq(printAttempts.id, attemptId))
          .run()
      } catch (error) {
        discardFiles([relativePath])
        throw error
      }
    },
    update(record, transition = {}) {
      db.transaction((tx) => {
        const updated = tx
          .update(printJobs)
          .set(jobValues(record))
          .where(
            and(eq(printJobs.id, record.job.id), isNull(printJobs.removedAt)),
          )
          .run()
        if (updated.changes !== 1) {
          throw new Error('Print job does not exist')
        }
        if (transition.attempt) {
          writeAttempt(tx, record, transition.attempt)
        }
        if (transition.event) {
          insertEvent(
            tx,
            record,
            transition.event,
            transition.attempt?.id ?? record.attemptId,
          )
        }
      })
    },
  }
}

function insertEvent(
  tx: JobTransaction,
  record: JobRecord,
  event: JobEventInput,
  attemptId = record.attemptId,
): void {
  tx.insert(jobEvents)
    .values({
      actor: event.actor,
      attemptId: attemptId ?? null,
      detail: event.detail === undefined ? null : JSON.stringify(event.detail),
      eventType: event.eventType,
      jobId: record.job.id,
      timestamp: record.job.updatedAt,
    })
    .run()
}

/** 创建尝试或推进其阶段；进入结束阶段时记录完成时间和耗时。 */
function writeAttempt(
  tx: JobTransaction,
  record: JobRecord,
  change: AttemptChange,
): void {
  const at = record.job.updatedAt
  if (change.kind === 'start') {
    const latest = tx
      .select({ value: max(printAttempts.attemptNumber) })
      .from(printAttempts)
      .where(eq(printAttempts.jobId, record.job.id))
      .get()
    tx.insert(printAttempts)
      .values({
        attemptNumber: (latest?.value ?? 0) + 1,
        copies: change.copies,
        id: change.id,
        jobId: record.job.id,
        printerName: change.printerName,
        startedAt: at,
        status: 'rendering',
      })
      .run()
    return
  }
  const finished = !['previewing', 'rendering', 'submitting'].includes(
    change.status,
  )
  const updated = tx
    .update(printAttempts)
    .set({
      copies: record.metadata.copies ?? 1,
      error: change.error ?? null,
      printerName: record.job.printerName,
      status: change.status,
      warnings: JSON.stringify(change.warnings),
      ...(change.pages === undefined ? {} : { pages: change.pages }),
      ...(change.status === 'previewing' ? { previewingAt: at } : {}),
      ...(change.status === 'submitting' ? { submittingAt: at } : {}),
      ...(finished
        ? {
            durationMs: sql`max(${at} - ${printAttempts.startedAt}, 0)`,
            finishedAt: at,
          }
        : {}),
    })
    .where(
      and(
        eq(printAttempts.id, change.id),
        eq(printAttempts.jobId, record.job.id),
        isNull(printAttempts.finishedAt),
      ),
    )
    .run()
  if (updated.changes !== 1) {
    throw new Error('Print attempt is not active for this job')
  }
}

function jobValues(record: JobRecord): JobValues {
  const { job, metadata } = record
  return {
    cancelRequested: Boolean(record.cancelRequested),
    completedAt: isTerminalJobStatus(job.status) ? job.updatedAt : null,
    copies: metadata.copies ?? null,
    createdAt: job.createdAt,
    currentAttemptId: record.attemptId ?? null,
    documentName: metadata.name ?? null,
    error: job.error ?? null,
    format: metadata.format ?? null,
    id: job.id,
    idempotencyKey: record.idempotencyKey,
    owner: record.owner,
    paused: Boolean(metadata.paused),
    previousJobId: metadata.previousJobId ?? null,
    printerName: job.printerName,
    printOptions: metadata.options ? JSON.stringify(metadata.options) : null,
    queuePosition: record.queuePosition ?? null,
    requestDigest: record.requestDigest,
    sequence: job.sequence,
    source: job.source,
    startedAt: metadata.startedAt ?? null,
    status: job.status,
    totalPages: metadata.pages ?? null,
    updatedAt: job.updatedAt,
    warnings: JSON.stringify(job.warnings),
  }
}

function decodeRecord(row: JobRow): JobRecord {
  const options = parseJson(row.printOptions)
  const record: JobRecord = {
    hasContent: row.documentSnapshotId !== null && row.dataSnapshotId !== null,
    idempotencyKey: row.idempotencyKey,
    job: {
      createdAt: row.createdAt,
      id: row.id,
      printerName: row.printerName,
      sequence: row.sequence,
      source: row.source,
      status: row.status,
      updatedAt: row.updatedAt,
      warnings: stringArray(row.warnings),
      ...(row.error === null ? {} : { error: row.error }),
    },
    metadata: omitNull({
      copies: row.copies,
      format: row.format,
      name: row.documentName,
      options: isObject(options) ? options : null,
      pages: row.totalPages,
      paused: row.paused || null,
      previousJobId: row.previousJobId,
      startedAt: row.startedAt,
    }),
    owner: row.owner,
    requestDigest: row.requestDigest,
    ...(row.cancelRequested ? { cancelRequested: true } : {}),
    ...(row.currentAttemptId === null
      ? {}
      : { attemptId: row.currentAttemptId }),
  }
  if (row.queuePosition !== null) {
    record.queuePosition = row.queuePosition
  }
  return record
}

function decodeAttempt(
  row: typeof printAttempts.$inferSelect,
): DesktopJobAttempt {
  return {
    attemptNumber: row.attemptNumber,
    copies: row.copies,
    hasArtifact: row.artifactPath !== null,
    id: row.id,
    jobId: row.jobId,
    printerName: row.printerName,
    startedAt: row.startedAt,
    status: row.status,
    warnings: stringArray(row.warnings),
    ...omitNull({
      durationMs: row.durationMs,
      error: row.error,
      finishedAt: row.finishedAt,
      pages: row.pages,
      previewingAt: row.previewingAt,
      submittingAt: row.submittingAt,
    }),
  }
}

function decodeEvent(row: typeof jobEvents.$inferSelect): DesktopJobEvent {
  const detail = parseJson(row.detail)
  return {
    actor: row.actor,
    eventType: row.eventType,
    id: row.id,
    jobId: row.jobId,
    timestamp: row.timestamp,
    ...(row.attemptId === null ? {} : { attemptId: row.attemptId }),
    ...(isObject(detail) ? { detail } : {}),
  }
}

/** 按状态拆分的计数列。 */
function countColumns() {
  const status = (value: string) =>
    sql<number>`coalesce(sum(case when ${printJobs.status} = ${value} then 1 else 0 end), 0)`
  return {
    canceled: status('canceled'),
    failed: status('failed'),
    submitted: status('submitted'),
    total: count(),
    unknown: status('unknown'),
  }
}

function decodeCounts(
  row: JobStatisticsCounts | undefined,
): JobStatisticsCounts {
  return {
    canceled: Number(row?.canceled ?? 0),
    failed: Number(row?.failed ?? 0),
    submitted: Number(row?.submitted ?? 0),
    total: Number(row?.total ?? 0),
    unknown: Number(row?.unknown ?? 0),
  }
}

/** 统计分组键；日期按本地时区计算，周采用 ISO 8601 周编号。 */
function groupKey(group: JobStatisticsGroup): SQL<string> {
  const localTime = (format: string) =>
    sql<string>`strftime(${format}, ${printJobs.createdAt} / 1000, 'unixepoch', 'localtime')`
  switch (group) {
    case 'day':
      return localTime('%Y-%m-%d')
    case 'month':
      return localTime('%Y-%m')
    case 'printer':
      return sql<string>`${printJobs.printerName}`
    case 'source':
      return sql<string>`${printJobs.source}`
    case 'status':
      return sql<string>`${printJobs.status}`
    case 'week':
      return localTime('%G-W%V')
  }
}

function parseJson(value: null | string): unknown {
  if (!value) {
    return undefined
  }
  try {
    return JSON.parse(value) as unknown
  } catch {
    return undefined
  }
}

function stringArray(value: string): string[] {
  const parsed = parseJson(value)
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === 'string')
    : []
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 移除值为 null 的字段，使可选属性保持缺省。 */
function omitNull<T extends Record<string, unknown>>(
  value: T,
): { [K in keyof T]?: Exclude<T[K], null> } {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== null),
  ) as { [K in keyof T]?: Exclude<T[K], null> }
}
