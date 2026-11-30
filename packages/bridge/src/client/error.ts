import { ClientError, ProtocolError } from '@printstack/protocol'

/** 可辨识的 SDK 错误。提交相关错误带回可用于恢复的幂等键。 */
export class PrintClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly idempotencyKey?: string,
    cause?: unknown,
  ) {
    super(message, { cause })
    this.name = 'PrintClientError'
  }
}

export function failure(error: unknown, key?: string): PrintClientError {
  if (error instanceof PrintClientError && key === undefined) {
    return error
  }
  let code = 'INTERNAL_ERROR'
  if (
    error instanceof ProtocolError ||
    error instanceof ClientError ||
    error instanceof PrintClientError
  ) {
    code = error.code
  }
  return new PrintClientError(
    code,
    error instanceof Error ? error.message : code,
    key,
    error,
  )
}
