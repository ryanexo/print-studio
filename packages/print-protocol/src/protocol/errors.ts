/** 协议错误码及默认消息。接入方应使用错误码判断失败原因。 */
const messages = {
  ALREADY_AUTHENTICATED: 'Already authenticated',
  AUTHENTICATION_FAILED: 'Authentication failed',
  AUTHENTICATION_REQUIRED: 'Authentication required',
  HANDSHAKE_REQUIRED: 'Handshake required',
  INTERNAL_ERROR: 'Request failed',
  INVALID_PARAMS: 'Invalid parameters',
  INVALID_REQUEST: 'Invalid request',
  JOB_NOT_CANCELLABLE: 'Job is not cancellable',
  JOB_NOT_FOUND: 'Job not found',
  METHOD_NOT_FOUND: 'Unknown method',
  PAIRING_DECLINED: 'Pairing was declined',
  PAIRING_EXPIRED: 'Pairing expired',
  PAIRING_INVALID: 'Pairing code is invalid or expired',
  PRINTER_SELECTION_CANCELLED: 'Printer selection was cancelled',
  PRINTER_SELECTION_EXPIRED: 'Printer selection expired',
  PRINTER_SELECTION_UNAVAILABLE: 'Printer selection is unavailable',
  PROTOCOL_MISMATCH: 'Unsupported protocol version',
  QUEUE_FULL: 'Print queue is full',
  SERVER_BUSY: 'Too many concurrent requests',
  SUBMISSION_TOKEN_INVALID: 'Submission token is invalid or expired',
}

/** 可在线上失败响应中传递的稳定错误码。用它做分支判断，错误消息则用于展示或诊断。 */
export type ProtocolErrorCode = keyof typeof messages

/** 协议解码、会话校验或宿主处理失败时可抛出的错误；分派器可将其转换为线上失败响应。 */
export class ProtocolError extends Error {
  /**
   * 创建可按 `code` 识别的协议错误。
   *
   * @param code - 失败原因；调用方可通过实例的 `code` 读取。
   * @param message - 可随响应传给对端的说明，省略时使用该错误码对应的默认消息。
   */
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
