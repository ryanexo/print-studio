import type { TransportCloseReason } from '../transport/types'

/** 协议关闭类别 → WebSocket close code。 */
const CODE_BY_KIND: Record<TransportCloseReason['kind'], number> = {
  internal: 1011,
  policy: 1008,
  protocol: 1002,
}

/** WebSocket close code → 协议关闭类别。 */
const KIND_BY_CODE: Record<number, TransportCloseReason['kind']> = {
  1002: 'protocol',
  1008: 'policy',
  1011: 'internal',
}

/**
 * 将协议关闭原因映射为 WebSocket close code。
 *
 * @param reason - 协议关闭原因。
 * @returns close code 与 reason 文本。
 */
export function toCloseCode(reason?: TransportCloseReason): {
  code: number
  reasonText: string
} {
  if (!reason) {
    return { code: 1000, reasonText: '' }
  }
  return {
    code: CODE_BY_KIND[reason.kind] ?? 1011,
    reasonText: reason.message.slice(0, 120),
  }
}

/**
 * 从 WebSocket close 事件还原协议关闭原因。
 *
 * @param code - close code。
 * @param reasonText - close reason 文本。
 * @returns 协议关闭原因；正常关闭（1000/1001）返回 `undefined`。
 */
export function fromCloseCode(
  code: number,
  reasonText: string,
): TransportCloseReason | undefined {
  const kind = KIND_BY_CODE[code]
  if (!kind) {
    return undefined
  }
  return { kind, message: reasonText || kind }
}
