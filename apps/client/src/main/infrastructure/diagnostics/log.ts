import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { isAbsolute, join, normalize } from 'node:path'

import type { LoggingPreferences } from '@/shared/preferences'

const maxFileBytes = 5 * 1024 * 1024

/** 在内存中保留最近的诊断信息，并按配置写入本地轮转文件。 */
export function createDiagnosticLog(defaultDirectory?: string) {
  const entries: string[] = []
  let settings: LoggingPreferences = {
    directory: defaultDirectory ?? '',
    enabled: true,
  }
  let writeFailed = false

  /** 保留最近 200 条记录供工作区查看。 */
  function remember(entry: string): void {
    entries.push(entry)
    if (entries.length > 200) {
      entries.shift()
    }
  }

  return {
    /** 应用已验证和保存的日志配置，不删除历史日志。 */
    apply(value: LoggingPreferences): void {
      settings = { ...value }
      writeFailed = false
    },
    list(): string[] {
      return [...entries].reverse()
    },
    /** 验证日志目录及文件是否可写，但不修改当前配置。 */
    prepare(value: LoggingPreferences): LoggingPreferences {
      const directory = value.directory.trim() || defaultDirectory || ''
      if (!isAbsolute(directory) || directory.includes('\0')) {
        throw new Error('日志目录必须是绝对路径')
      }
      const next = { directory: normalize(directory), enabled: value.enabled }
      if (next.enabled) {
        mkdirSync(next.directory, { recursive: true })
        appendFileSync(join(next.directory, 'client.log'), '', { mode: 0o600 })
      }
      return next
    },
    record(message: string): void {
      if (!settings.enabled) {
        return
      }
      const timestamp = new Date().toISOString()
      const entry = `${timestamp} ${message}`
      remember(entry)
      if (!settings.directory) {
        return
      }
      try {
        const file = join(settings.directory, 'client.log')
        if (
          (statSync(file, { throwIfNoEntry: false })?.size ?? 0) >= maxFileBytes
        ) {
          renameSync(file, join(settings.directory, 'client.previous.log'))
        }
        appendFileSync(file, `${entry}\n`, { mode: 0o600 })
        writeFailed = false
      } catch (error) {
        if (!writeFailed) {
          writeFailed = true
          remember(`${timestamp} 写入日志文件失败：${String(error)}`)
          console.error(error)
        }
      }
    },
    /** 读取当前配置。 */
    settings(): LoggingPreferences {
      return { ...settings }
    },
  }
}
