import {
  formatDiagnosticDetails,
  isLogDate,
  localLogDate,
  parseDiagnosticEntry,
} from '../../shared/diagnostics'

const displayTime = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  hour12: false,
  minute: '2-digit',
  second: '2-digit',
})

/** 日志条目的来源域；`other` 只用于旧版无结构前缀的记录。 */
export const diagnosticKinds = [
  'app',
  'connection',
  'other',
  'pairing',
  'print',
  'service',
] as const

/** 工作区日志页支持组合注入的筛选条件，日期使用本地 YYYY-MM-DD。 */
export interface DiagnosticFilters {
  date?: string
  kind?: (typeof diagnosticKinds)[number]
  search?: string
}

/** 从路由读取可识别的单值条件。 */
export function readDiagnosticFilters(
  query: Record<string, unknown>,
): DiagnosticFilters {
  const { date, kind, search } = query
  return {
    date: isLogDate(date) ? date : undefined,
    kind: diagnosticKinds.find((value) => value === kind),
    search: typeof search === 'string' ? search : undefined,
  }
}

/** 旧版纯文本记录按消息前缀推断分类。 */
function legacyKind(message: string): NonNullable<DiagnosticFilters['kind']> {
  if (/^(配对成功|撤销信任)：/.test(message)) {
    return 'pairing'
  }
  if (/^(认证成功|网页连接|网页断开)：/.test(message)) {
    return 'connection'
  }
  if (/^服务(启动|监听)：/.test(message)) {
    return 'service'
  }
  return 'other'
}

/** 从结构化前缀或旧版前缀推断来源域与级别。 */
function entryKind(
  message: string,
  domain: string | undefined,
  level: string | undefined,
): {
  kind: NonNullable<DiagnosticFilters['kind']>
  level: 'error' | 'info' | 'warn'
} {
  if (
    domain === 'app' ||
    domain === 'connection' ||
    domain === 'pairing' ||
    domain === 'print' ||
    domain === 'service'
  ) {
    return {
      kind: domain,
      level: level === 'error' || level === 'warn' ? level : 'info',
    }
  }
  // 旧版记录：失败与错误按级别呈现，其余按前缀归类为对应来源域。
  if (/^[^：:]*?(失败|错误)[：:]/.test(message)) {
    return { kind: 'other', level: 'error' }
  }
  return { kind: legacyKind(message), level: 'info' }
}

/** 将实际文件字节数换算成便于比较的二进制单位。 */
export function formatLogSize(bytes: number): string {
  const KiB = 1024
  const MiB = KiB * KiB
  const GiB = MiB * KiB
  if (bytes < KiB) {
    return `${bytes} B`
  }
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
  if (bytes < MiB) {
    return `${format.format(bytes / KiB)} KiB`
  }
  if (bytes < GiB) {
    return `${format.format(bytes / MiB)} MiB`
  }
  return `${format.format(bytes / GiB)} GiB`
}

/** 拆分宿主记录并保留原文供搜索与导出；快照中的重复记录分别占一行。 */
export function diagnosticRow(raw: string, id: number) {
  const prefix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /.exec(raw)?.[0]
  const timestamp = prefix?.trim()
  const instant = timestamp ? new Date(timestamp) : undefined
  const valid = instant && Number.isFinite(instant.getTime())
  const body = valid && prefix ? raw.slice(prefix.length) : raw
  const parsed = parseDiagnosticEntry(body)
  const { kind, level } = entryKind(
    parsed?.message ?? body,
    parsed?.domain,
    parsed?.level,
  )
  return {
    date: valid ? localLogDate(instant) : '',
    id,
    kind,
    level,
    message: parsed?.message ?? body,
    raw,
    technical:
      parsed && (parsed.details || parsed.event || parsed.outcome)
        ? formatDiagnosticDetails({
            code: parsed.details?.code,
            reason: parsed.details?.reason,
            ...parsed.details,
            event: parsed.event,
            outcome: parsed.outcome,
          })
        : '',
    time: valid ? displayTime.format(instant) : '',
    timestamp,
  }
}
