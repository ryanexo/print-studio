import { ClientError, ProtocolError } from '@printstack/protocol'

/** 网页 SDK 允许返回的错误码；未知的协议错误统一归入 INTERNAL_ERROR。 */
export const PRINT_CLIENT_ERROR_CODES = Object.freeze([
  'ALREADY_AUTHENTICATED',
  'AUTHENTICATION_FAILED',
  'AUTHENTICATION_REQUIRED',
  'CLIENT_OVERLOADED',
  'CLOSED',
  'CONNECT_FAILED',
  'HANDSHAKE_REQUIRED',
  'IDEMPOTENCY_CONFLICT',
  'INTERNAL_ERROR',
  'INVALID_PARAMS',
  'INVALID_REQUEST',
  'JOB_NOT_CANCELLABLE',
  'JOB_NOT_FOUND',
  'MESSAGE_TOO_LARGE',
  'METHOD_NOT_FOUND',
  'NOT_CONNECTED',
  'PAIRING_CODE_REQUIRED',
  'PAIRING_IN_PROGRESS',
  'PAIRING_INVALID',
  'PRINTER_SELECTION_CANCELLED',
  'PRINTER_UNAVAILABLE',
  'PROTOCOL_MISMATCH',
  'QUEUE_FULL',
  'REQUEST_CANCELLED',
  'REQUEST_TIMEOUT',
  'SERVER_BUSY',
] as const)

/** 网页应用可据此区分 SDK 的已知失败。 */
export type PrintClientErrorCode = (typeof PRINT_CLIENT_ERROR_CODES)[number]

const errorCodes = new Set<string>(PRINT_CLIENT_ERROR_CODES)

function isErrorCode(code: unknown): code is PrintClientErrorCode {
  return typeof code === 'string' && errorCodes.has(code)
}

/** 可辨识的 SDK 错误。提交相关错误带回可用于恢复的幂等键。 */
export class PrintClientError extends Error {
  readonly code: PrintClientErrorCode

  readonly protocolCode?: string
  readonly retryable?: boolean
  readonly retryAfterMs?: number

  constructor(
    code: PrintClientErrorCode,
    message: string,
    readonly idempotencyKey?: string,
    cause?: unknown,
  ) {
    super(message, { cause })
    this.code = code
    this.name = 'PrintClientError'
    if (cause instanceof ProtocolError || cause instanceof PrintClientError) {
      this.protocolCode =
        cause instanceof ProtocolError ? cause.code : cause.protocolCode
      this.retryAfterMs = cause.retryAfterMs
      this.retryable = cause.retryable
    }
  }
}

export function failure(error: unknown, key?: string): PrintClientError {
  if (
    error instanceof PrintClientError &&
    isErrorCode(error.code) &&
    (key === undefined || error.idempotencyKey === key)
  ) {
    return error
  }
  const code =
    (error instanceof ProtocolError ||
      error instanceof ClientError ||
      error instanceof PrintClientError) &&
    isErrorCode(error.code)
      ? error.code
      : 'INTERNAL_ERROR'
  const idempotencyKey =
    key ??
    (error instanceof PrintClientError ? error.idempotencyKey : undefined)
  const message =
    (error instanceof Error && error.message) ||
    (code === 'INTERNAL_ERROR' ? 'Unexpected print client error' : code)
  return new PrintClientError(code, message, idempotencyKey, error)
}
