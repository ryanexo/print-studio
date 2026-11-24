import type { TransportClose } from '../rpc/transport.js'

/**
 * 各关闭类别使用的 WebSocket 关闭码。浏览器只能发送 3000–4999 的自定义码，Node 使用标准码。
 *
 * @example
 * ```ts
 * socket.close(closeCodes.browser[reason.kind], reason.message)
 * ```
 */
export const closeCodes = {
  browser: { internal: 4011, policy: 4008, protocol: 4002 },
  node: { internal: 1011, policy: 1008, protocol: 1002 },
} as const

/** 关闭码对应的关闭类别，覆盖 {@link closeCodes} 和含义明确的标准码。 */
const closeKinds: Readonly<Record<number, TransportClose['kind']>> = {
  1002: 'protocol',
  1003: 'protocol',
  1007: 'protocol',
  1008: 'policy',
  1009: 'policy',
  1011: 'internal',
  4002: 'protocol',
  4008: 'policy',
  4011: 'internal',
}

/**
 * 将 WebSocket 关闭事件还原为关闭原因。
 *
 * @param event - 关闭事件中的状态码和原因说明。
 * @returns 关闭类别和原因说明；正常关闭、无状态码和异常中断没有说明，返回 `undefined`。
 * @example
 * ```ts
 * const reason = toTransportClose({ code: 1008, reason: 'Trust revoked' })
 * ```
 */
export function toTransportClose(event: {
  code: number
  reason: string
}): TransportClose | undefined {
  const kind = closeKinds[event.code]
  return kind ? { kind, message: event.reason } : undefined
}
