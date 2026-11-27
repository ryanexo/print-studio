/** 核心错误码；业务扩展可定义其他字符串错误码。 */
export type ProtocolErrorCode =
  | 'ALREADY_AUTHENTICATED'
  | 'AUTHENTICATION_FAILED'
  | 'AUTHENTICATION_REQUIRED'
  | 'HANDSHAKE_REQUIRED'
  | 'INTERNAL_ERROR'
  | 'INVALID_PARAMS'
  | 'INVALID_REQUEST'
  | 'METHOD_NOT_FOUND'
  | 'PROTOCOL_MISMATCH'
  | 'REQUEST_CANCELLED'
  | 'SERVER_BUSY'

/** 可在线上交付的安全错误；宿主不得放入凭据或内部堆栈。 */
export class ProtocolError extends Error {
  constructor(
    readonly code: string,
    message = code,
    readonly retryAfterMs?: number,
  ) {
    super(message)
  }

  toWire(): { code: string; message: string; retryAfterMs?: number } {
    return {
      code: this.code,
      message: this.message,
      retryAfterMs: this.retryAfterMs,
    }
  }
}
