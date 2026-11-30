import type { TextTransport, TransportCloseReason } from '../transport/types'

import { exceedsByteLimit } from '../transport/utf8'

/** 发送缓冲不可用时的本地错误，携带通用的关闭原因。 */
export class SendBufferError extends Error {
  constructor(readonly reason: TransportCloseReason) {
    super(reason.message)
    this.name = 'SendBufferError'
  }
}

/** 按传输报告的积压和本次文本的 UTF-8 大小检查预算后立即发送。 */
export function sendWithBudget(
  transport: TextTransport,
  text: string,
  maxBytes: number,
): void {
  let buffered: number
  try {
    buffered = transport.bufferedBytes()
  } catch {
    throw new SendBufferError({
      kind: 'internal',
      message: 'send buffer unavailable',
    })
  }
  if (!Number.isSafeInteger(buffered) || buffered < 0)
    throw new SendBufferError({
      kind: 'internal',
      message: 'send buffer unavailable',
    })
  if (exceedsByteLimit(text, maxBytes - buffered))
    throw new SendBufferError({ kind: 'policy', message: 'send buffer limit' })
  transport.send(text)
}
