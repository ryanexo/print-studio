/** 协议错误码及默认消息。接入方应使用错误码判断失败原因。 */
const messages = {
  ALREADY_AUTHENTICATED: 'Already authenticated',
  AUTHENTICATION_FAILED: 'Authentication failed',
  AUTHENTICATION_REQUIRED: 'Authentication required',
  HANDSHAKE_REQUIRED: 'Handshake required',
  IDEMPOTENCY_CONFLICT:
    'Idempotency key already belongs to a different request',
  INTERNAL_ERROR: 'Request failed',
  INVALID_PARAMS: 'Invalid parameters',
  INVALID_REQUEST: 'Invalid request',
  JOB_NOT_FOUND: 'Job not found',
  METHOD_NOT_FOUND: 'Unknown method',
  PAIRING_DECLINED: 'Pairing was declined',
  PAIRING_EXPIRED: 'Pairing expired',
  PAIRING_INVALID: 'Pairing code is invalid or expired',
  PROTOCOL_MISMATCH: 'Unsupported protocol version',
  QUEUE_FULL: 'Print queue is full',
}

/** 可以通过 WebSocket 返回的错误码。 */
export type ProtocolErrorCode = keyof typeof messages

/** 带稳定错误码的协议错误。 */
export class ProtocolError extends Error {
  constructor(
    readonly code: ProtocolErrorCode,
    message = messages[code],
  ) {
    super(message)
  }
}

/** 判断错误码是否属于当前协议。 */
export function isProtocolErrorCode(
  value: unknown,
): value is ProtocolErrorCode {
  return typeof value === 'string' && Object.hasOwn(messages, value)
}
