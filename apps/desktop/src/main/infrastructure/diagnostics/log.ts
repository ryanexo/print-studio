import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { open } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'

import type {
  DailyLogSnapshot,
  DiagnosticEntry,
} from '../../../shared/diagnostics'
import type { LoggingPreferences } from '../../../shared/preferences'

import {
  formatDiagnosticEntry,
  isLogDate,
  localLogDate,
  MAX_LOG_VIEW_BYTES,
} from '../../../shared/diagnostics'
import { DEFAULT_LOG_RETENTION_DAYS } from '../../../shared/preferences'

const MAX_LOG_SEGMENT_BYTES = 32 * 1024 * 1024
const MAX_LOG_RECORD_BYTES = 8 * 1024

/** 当前目录中由客户端管理的日志文件。 */
interface LogFile {
  bytes: number
  date?: string
  name: string
}

/** 读取日志尾部，避免大文件阻塞工作区并丢弃从中间截断的首条记录。 */
async function readRecentEntries(
  path: string,
  snapshotBytes: number,
  limit: number,
): Promise<string[]> {
  const file = await open(path, 'r')
  try {
    const stat = await file.stat()
    const size = Math.min(snapshotBytes, stat.size)
    const offset = Math.max(0, size - limit)
    const prefix = offset > 0 ? 1 : 0
    const buffer = Buffer.alloc(size - offset + prefix)
    const { bytesRead } = await file.read(
      buffer,
      0,
      buffer.length,
      offset - prefix,
    )
    const records = buffer
      .toString('utf8', prefix, bytesRead)
      .replace(/\n$/, '')
      .split(/\n(?!\t)/)
    // 多读取一个字节，区分恰好命中记录起点与中途截断。
    if (prefix && (buffer[0] !== 10 || buffer[1] === 9)) {
      records.shift()
    }
    return records
      .filter(Boolean)
      .reverse()
      .map((entry) => entry.replaceAll('\n\t', '\n'))
  } finally {
    await file.close()
  }
}

/** 按本地日期保存日志，同步追加便于清理、切换目录和退出。 */
export function createDiagnosticLog(defaultDirectory?: string) {
  let settings: LoggingPreferences = {
    directory: defaultDirectory ?? '',
    enabled: true,
    retentionDays: DEFAULT_LOG_RETENTION_DAYS,
  }
  let lastCleanup = ''
  let writeFailed = false

  /** 枚举普通日志文件，不计入其他程序或用户保存的文件。 */
  function files(directory = settings.directory): LogFile[] {
    if (!directory || !lstatSync(directory, { throwIfNoEntry: false })) {
      return []
    }
    return readdirSync(directory, { withFileTypes: true }).flatMap((item) => {
      if (!item.isFile()) {
        return []
      }
      const date = /^client-(\d{4}-\d{2}-\d{2})(?:\.previous)?\.log$/.exec(
        item.name,
      )?.[1]
      if (
        !isLogDate(date) &&
        item.name !== 'client.log' &&
        item.name !== 'client.previous.log'
      ) {
        return []
      }
      const stat = lstatSync(join(directory, item.name), {
        throwIfNoEntry: false,
      })
      if (!stat?.isFile()) {
        return []
      }
      return [{ bytes: stat.size, date, name: item.name }]
    })
  }

  /** 按本地日历和保留天数计算最早可查看的日志日期。 */
  function oldestLogDate(): string {
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - settings.retentionDays + 1)
    return localLogDate(cutoff)
  }

  /** 清理过期日期的分卷，不删除同目录中不由客户端管理的文件。 */
  function prune(): void {
    const oldest = oldestLogDate()
    for (const { date, name } of files()) {
      if (date && date < oldest) {
        rmSync(join(settings.directory, name), { force: true })
      }
    }
  }

  /** 控制记录体积，字段过长时保留事件、级别和可读消息。 */
  function encodeEntry(now: Date, entry: DiagnosticEntry): string {
    const prefix = now.toISOString() + ' '
    const body = formatDiagnosticEntry(entry)
    if (Buffer.byteLength(body) <= MAX_LOG_RECORD_BYTES) {
      return prefix + body + '\n'
    }
    return (
      prefix +
      formatDiagnosticEntry({
        ...entry,
        details: { fieldsOmitted: true },
        message: entry.message.slice(0, 1024),
      }) +
      '\n'
    )
  }

  /** 把一条条目写入当前配置对应的文件；写失败只报告一次。 */
  function write(entry: DiagnosticEntry): void {
    if (!settings.enabled || !settings.directory) {
      return
    }
    try {
      const now = new Date()
      const date = localLogDate(now)
      const needsCleanup = lastCleanup !== date
      if (needsCleanup) {
        mkdirSync(settings.directory, { recursive: true })
      }
      const file = join(settings.directory, `client-${date}.log`)
      const existing = lstatSync(file, { throwIfNoEntry: false })
      if (existing && !existing.isFile()) {
        throw new Error('无效的日志文件')
      }
      const line = encodeEntry(now, entry)
      if (
        existing &&
        existing.size + Buffer.byteLength(line) > MAX_LOG_SEGMENT_BYTES
      ) {
        const previous = join(settings.directory, `client-${date}.previous.log`)
        const target = lstatSync(previous, { throwIfNoEntry: false })
        if (target && !target.isFile()) {
          throw new Error('无效的日志分卷')
        }
        renameSync(file, previous)
      }
      appendFileSync(file, line, { mode: 0o600 })
      if (needsCleanup) {
        prune()
        lastCleanup = date
      }
      writeFailed = false
    } catch (error) {
      if (!writeFailed) {
        writeFailed = true
        console.error('写入诊断日志失败', error)
      }
    }
  }

  return {
    /** 应用已保存的配置，并尝试清理过期文件。 */
    apply(value: LoggingPreferences): void {
      settings = { ...value }
      lastCleanup = ''
      writeFailed = false
      try {
        prune()
        lastCleanup = localLogDate(new Date())
      } catch (error) {
        console.error('清理过期诊断日志失败', error)
      }
    },
    /** 清除客户端管理的每日文件以及旧版轮转文件。 */
    clear(directory = settings.directory): void {
      if (!isAbsolute(directory)) {
        return
      }
      writeFailed = false
      for (const { name } of files(directory)) {
        rmSync(join(directory, name), { force: true })
      }
    },
    /** 仅读取指定日期；未指定时取最近有记录的一天。 */
    async list(date?: string): Promise<DailyLogSnapshot> {
      if (date !== undefined && !isLogDate(date)) {
        throw new Error('无效的日志日期')
      }
      const directory = settings.directory
      const oldest = oldestLogDate()
      const inventory = files(directory)
      const dates = [
        ...new Set(
          inventory.flatMap(({ bytes, date }) =>
            date && date >= oldest && bytes > 0 ? [date] : [],
          ),
        ),
      ]
        .sort()
        .reverse()
      const selected = date ?? dates[0] ?? null
      const segments = inventory.filter(
        (file) =>
          selected !== null &&
          file.date === selected &&
          selected >= oldest &&
          file.bytes > 0,
      )
      // 日文件排在同日的 previous 分卷前面，先读最新的一卷。
      segments.sort((left, right) => (left.name < right.name ? -1 : 1))
      const dayBytes = segments.reduce((total, file) => total + file.bytes, 0)
      const entries: string[] = []
      let remaining = MAX_LOG_VIEW_BYTES
      for (const segment of segments) {
        if (remaining <= 0 || !segment.bytes) {
          break
        }
        const records = await readRecentEntries(
          join(directory, segment.name),
          segment.bytes,
          remaining,
        )
        for (const record of records) {
          entries.push(record)
        }
        remaining -= segment.bytes
      }
      return {
        date: selected,
        dates,
        dayBytes,
        entries,
        totalBytes: inventory.reduce((total, file) => total + file.bytes, 0),
        truncated: dayBytes > MAX_LOG_VIEW_BYTES,
      }
    },
    /** 验证目录可写，避免生成没有记录的日期文件。 */
    prepare(value: LoggingPreferences): LoggingPreferences {
      const directory = value.directory.trim() || defaultDirectory || ''
      if (!isAbsolute(directory) || directory.includes('\0')) {
        throw new Error('日志目录必须是绝对路径')
      }
      if (value.enabled) {
        mkdirSync(directory, { recursive: true })
        const probe = join(directory, '.client-log-' + randomUUID())
        const fd = openSync(probe, 'wx', 0o600)
        try {
          closeSync(fd)
        } finally {
          rmSync(probe)
        }
      }
      return { ...value, directory: normalize(directory) }
    },
    /** 把一条结构化条目追加到本地日期对应的文件。 */
    record(entry: DiagnosticEntry): void {
      write(entry)
    },
    /** 读取当前配置。 */
    settings(): LoggingPreferences {
      return { ...settings }
    },
    /** 最近一次写入是否失败；失败期间条目只进入控制台。 */
    writeFailed(): boolean {
      return writeFailed
    },
  }
}
