/** 客户端本地错误码；不属于线上错误码注册表。 */
export type ClientErrorCode =
  | 'CLIENT_OVERLOADED'
  | 'CLOSED'
  | 'CONNECT_FAILED'
  | 'MESSAGE_TOO_LARGE'
  | 'NOT_CONNECTED'
  | 'PROTOCOL_MISMATCH'
  | 'REQUEST_TIMEOUT'

/** 客户端本地失败；未产生线上响应。用 `code` 分支处理。 */
export class DesktopClientError extends Error {
  /**
   * 创建客户端错误。
   *
   * @param code - 本地错误码。
   * @param message - 说明文本。
   * @param retryAfterMs - 建议的重试等待毫秒数。
   * @param options - 错误选项；可携带 `cause` 保留根因。
   */
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly retryAfterMs?: number,
    options?: { cause?: unknown },
  ) {
    super(message, options)
  }
}
