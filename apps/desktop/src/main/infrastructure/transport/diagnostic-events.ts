import type { RequestObservation, SessionInfo } from '@printstack/protocol'

import { randomUUID } from 'node:crypto'

import type { DiagnosticEntry } from '../../../shared/diagnostics'

const requestEvents = new Map([
  [
    'desktop-info.get',
    { event: 'connection.public_info', label: '公开信息查询' },
  ],
  ['handshake', { event: 'connection.handshake', label: '协议握手' }],
  [
    'session.authenticate',
    { event: 'connection.authentication', label: '认证' },
  ],
])
const WINDOW_MS = 10_000
const MAX_ENTRIES_PER_GROUP = 100

/** 将连接观测转换为安全的桌面日志，并限制各来源域和级别的写入速率。 */
export function createConnectionDiagnostics(
  sink: ((entry: DiagnosticEntry) => void) | undefined,
) {
  const listener = randomUUID()
  const counts = new Map<string, { suppressed: number; written: number }>()
  let windowStart = Date.now()

  /** 即使注入的写入器失败，也不改变连接和授权结果。 */
  function emit(entry: DiagnosticEntry): void {
    try {
      sink?.(entry)
    } catch (error) {
      console.error('记录连接诊断失败', error)
    }
  }

  /** 汇总此窗口被限频的事件，避免逐条重试写入。 */
  function flush(): void {
    for (const [group, { suppressed }] of counts) {
      if (suppressed) {
        emit({
          details: { count: suppressed, group },
          domain: 'connection',
          event: 'connection.log_suppressed',
          level: 'warn',
          message: '部分连接日志已限频',
        })
      }
    }
    counts.clear()
  }

  /** 添加监听器代际标识，避免重新监听后复用相同会话编号。 */
  function sessionInfo(session: Readonly<SessionInfo>) {
    return {
      origin: session.origin,
      sessionId: `${listener}/${session.id}`,
      trust: session.principal?.id,
    }
  }

  /** 使用受限分组保留近期诊断，避免重连与拒绝风暴放大磁盘写入。 */
  function log(entry: DiagnosticEntry): void {
    if (!sink) {
      return
    }
    const now = Date.now()
    if (now < windowStart || now - windowStart >= WINDOW_MS) {
      flush()
      windowStart = now
    }
    const group = `${entry.domain}.${entry.level}`
    const count = counts.get(group) ?? { suppressed: 0, written: 0 }
    counts.set(group, count)
    if (count.written >= MAX_ENTRIES_PER_GROUP) {
      count.suppressed++
      return
    }
    count.written++
    emit(entry)
  }

  /** 记录接入层、连接配额或 TLS 拒绝；仅接收调用方提供的固定原因码。 */
  function reject(
    code: string,
    layer: 'protocol' | 'tls' | 'websocket',
    transportCode?: string,
  ): void {
    log({
      details: { code, layer, transportCode },
      domain: 'connection',
      event: 'connection.rejected',
      level: 'warn',
      message: '网页接入被拒',
      outcome: 'rejected',
    })
  }

  /** 只记录与连接诊断相关的已知方法，不保存请求参数或响应结果。 */
  function request(observation: Readonly<RequestObservation>): void {
    const kind = requestEvents.get(observation.method)
    if (!kind) {
      return
    }
    const { code, durationMs, extensions, method, sequence, session } =
      observation
    let negotiated: string | undefined
    if (extensions) {
      negotiated = Object.entries(extensions)
        .map(([id, version]) => `${id}@${version}`)
        .join(',')
    }
    let outcome: DiagnosticEntry['outcome'] = code ? 'failed' : 'succeeded'
    let status = code ? '失败' : '成功'
    if (code === 'REQUEST_CANCELLED') {
      outcome = 'cancelled'
      status = '已取消'
    }
    log({
      details: {
        ...sessionInfo(session),
        code,
        durationMs,
        extensions: negotiated,
        method,
        request: sequence,
      },
      domain: 'connection',
      event: kind.event,
      level: code ? 'warn' : 'info',
      message: kind.label + status,
      outcome,
    })
  }

  return { flush, log, reject, request, sessionInfo }
}
