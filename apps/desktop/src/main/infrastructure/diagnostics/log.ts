import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { open } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'

import type { DailyLogSnapshot } from '../../../shared/diagnostics'
import type { LoggingPreferences } from '../../../shared/preferences'

import { isLogDate, localLogDate } from '../../../shared/diagnostics'
import { DEFAULT_LOG_RETENTION_DAYS } from '../../../shared/preferences'

const MAX_LOG_VIEW_BYTES = 5 * 1024 * 1024

/** 读取日志尾部，避免大文件阻塞工作区并丢弃从中间截断的首条记录。 */
async function readRecentEntries(path: string): Promise<string[]> {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    const offset = Math.max(0, size - MAX_LOG_VIEW_BYTES)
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

  /** 枚举本目录中的普通日志文件，可选清理保留窗口之外的日期。 */
  function dailyFiles(
    mode: 'all' | 'prune' | 'visible',
    directory = settings.directory,
  ): string[] {
    const { retentionDays } = settings
    if (!directory || !lstatSync(directory, { throwIfNoEntry: false })) {
      return []
    }
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - retentionDays + 1)
    const oldest = localLogDate(cutoff)
    const dates: string[] = []
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      const date = /^client-(\d{4}-\d{2}-\d{2})\.log$/.exec(item.name)?.[1]
      if (!item.isFile() || !isLogDate(date)) {
        continue
      }
      const file = join(directory, item.name)
      if (date < oldest && mode !== 'all') {
        if (mode === 'prune') {
          rmSync(file, { force: true })
        }
      } else if (
        mode === 'all' ||
        (lstatSync(file, { throwIfNoEntry: false })?.size ?? 0) > 0
      ) {
        dates.push(date)
      }
    }
    return dates.sort().reverse()
  }

  return {
    /** 应用已保存的配置，并尝试清理过期文件。 */
    apply(value: LoggingPreferences): void {
      settings = { ...value }
      lastCleanup = ''
      writeFailed = false
      try {
        dailyFiles('prune')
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
      for (const name of [
        ...dailyFiles('all', directory).map((date) => `client-${date}.log`),
        'client.log',
        'client.previous.log',
      ]) {
        const file = join(directory, name)
        if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
          rmSync(file, { force: true })
        }
      }
    },
    /** 仅读取指定日期；未指定时取最近有记录的一天。 */
    async list(date?: string): Promise<DailyLogSnapshot> {
      if (date !== undefined && !isLogDate(date)) {
        throw new Error('无效的日志日期')
      }
      const dates = dailyFiles('visible')
      const selected = date ?? dates[0] ?? null
      const entries =
        selected && dates.includes(selected)
          ? await readRecentEntries(
              join(settings.directory, `client-${selected}.log`),
            )
          : []
      return { date: selected, dates, entries }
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
    /** 把一条完整记录追加到本地日期对应的文件。 */
    record(message: string): void {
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
        appendFileSync(
          file,
          `${now.toISOString()} ${message.replaceAll('\n', '\n\t')}\n`,
          { mode: 0o600 },
        )
        if (needsCleanup) {
          dailyFiles('prune')
          lastCleanup = date
        }
        writeFailed = false
      } catch (error) {
        if (!writeFailed) {
          writeFailed = true
          console.error('写入诊断日志失败', error)
        }
      }
    },
    /** 读取当前配置。 */
    settings(): LoggingPreferences {
      return { ...settings }
    },
  }
}
