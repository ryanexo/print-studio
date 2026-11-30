import { isLogDate, localLogDate } from '../../shared/diagnostics'

const displayTime = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  hour12: false,
  minute: '2-digit',
  second: '2-digit',
})

/** 已有诊断消息格式可识别的分类。 */
export const diagnosticKinds = [
  'service',
  'connection',
  'pairing',
  'error',
  'other',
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

/** 按诊断消息前缀分类，未知消息保持可见。 */
function diagnosticKind(
  message: string,
): NonNullable<DiagnosticFilters['kind']> {
  if (/^[^：:]*?(失败|错误)[：:]/.test(message)) {
    return 'error'
  }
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

/** 拆分宿主记录并保留原文供搜索与导出；快照中的重复记录分别占一行。 */
export function diagnosticRow(raw: string, id: number) {
  const prefix = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /.exec(raw)?.[0]
  const timestamp = prefix?.trim()
  const instant = timestamp ? new Date(timestamp) : undefined
  const valid = instant && Number.isFinite(instant.getTime())
  const message = valid && prefix ? raw.slice(prefix.length) : raw
  const date = valid ? localLogDate(instant) : ''
  return {
    date,
    id,
    kind: diagnosticKind(message),
    message,
    raw,
    time: valid ? displayTime.format(instant) : '',
    timestamp,
  }
}
