/** 单日诊断快照及当前目录中可查看的本地日期。 */
export interface DailyLogSnapshot {
  date: null | string
  dates: string[]
  dayBytes: number
  entries: string[]
  totalBytes: number
  truncated: boolean
}

/** 单次工作区查询最多读取最近的日志字节数，不限制磁盘上的日志容量。 */
export const MAX_LOG_VIEW_BYTES = 20 * 1024 * 1024

/** 诊断条目的严重级别。 */
export type DiagnosticLevel = 'error' | 'info' | 'warn'

/** 诊断条目的来源域。 */
export type DiagnosticDomain =
  'app' | 'connection' | 'pairing' | 'print' | 'service'

/** 结构化诊断条目；`details` 只放可读标量，禁止令牌、摘要等凭据。 */
export interface DiagnosticEntry {
  details?: Record<string, boolean | null | number | string | undefined>
  domain: DiagnosticDomain
  event?: string
  level: DiagnosticLevel
  message: string
  outcome?: 'cancelled' | 'failed' | 'rejected' | 'succeeded'
}

/** 以单行 JSON 保留事件、结果及技术字段，避免多行文本破坏记录边界。 */
export function formatDiagnosticEntry(entry: DiagnosticEntry): string {
  return JSON.stringify(entry)
}

/** 把标量字段格式化为 `key=value` 序列；含空白的字符串值加引号。 */
export function formatDiagnosticDetails(
  details: NonNullable<DiagnosticEntry['details']>,
): string {
  return Object.entries(details)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const text =
        typeof value === 'string' && /[\s"=]/.test(value)
          ? `"${value.replaceAll('"', '\\"')}"`
          : String(value)
      return `${key}=${text}`
    })
    .join(' ')
}

/** 结构化条目的级别与来源域前缀。 */
const ENTRY_PREFIX_PATTERN = /^\[(error|info|warn)\]\[([a-z]+)\] (.*)$/s

/** 读取结构化条目，也兼容已有的级别与来源域前缀。 */
export function parseDiagnosticEntry(body: string): null | {
  details?: DiagnosticEntry['details']
  domain: string
  event?: string
  level: DiagnosticLevel
  message: string
  outcome?: string
} {
  const match = ENTRY_PREFIX_PATTERN.exec(body)
  if (match) {
    return {
      domain: match[2],
      level: match[1] as DiagnosticLevel,
      message: match[3],
    }
  }
  if (!body.startsWith('{')) {
    return null
  }
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    return null
  }
  if (
    !value ||
    typeof value !== 'object' ||
    !('domain' in value) ||
    typeof value.domain !== 'string' ||
    !('level' in value) ||
    !isDiagnosticLevel(value.level) ||
    !('message' in value) ||
    typeof value.message !== 'string'
  ) {
    return null
  }
  const details = 'details' in value ? scalarDetails(value.details) : undefined
  return {
    details,
    domain: value.domain,
    event:
      'event' in value && typeof value.event === 'string'
        ? value.event
        : undefined,
    level: value.level,
    message: value.message,
    outcome:
      'outcome' in value && typeof value.outcome === 'string'
        ? value.outcome
        : undefined,
  }
}

/** 校验来自日志文件的级别。 */
function isDiagnosticLevel(value: unknown): value is DiagnosticLevel {
  return value === 'error' || value === 'warn' || value === 'info'
}

/** 日志文件不是受信输入，忽略不符合标量契约的技术字段。 */
function scalarDetails(value: unknown): DiagnosticEntry['details'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) =>
        item === null ||
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean',
    ),
  )
}

/** 使用系统本地日历生成日志日期键。 */
export function localLogDate(value: Date): string {
  return [
    String(value.getFullYear()).padStart(4, '0'),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0'),
  ].join('-')
}

/** 校验 IPC 和文件名中的公历日期，拒绝路径及溢出的日期。 */
export function isLogDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const parsed = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
  )
}
