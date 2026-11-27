/**
 * 客户端本地错误码；不属于线上错误码注册表。
 *
 * - `CLIENT_OVERLOADED`：本地发送队列已满或排队超时，请求未发出。
 * - `CLOSED`：连接已关闭或正在关闭，未决请求随之失败。
 * - `CONNECT_FAILED`：连接未能建立。
 * - `MESSAGE_TOO_LARGE`：序列化后的请求超过消息大小上限，未发出。
 * - `NOT_CONNECTED`：客户端尚未就绪，拒绝发起请求。
 * - `PROTOCOL_MISMATCH`：握手结果与本地契约不一致。
 * - `REQUEST_TIMEOUT`：请求在本地超时；对端可能仍在处理，结果未知。
 */
export type ClientErrorCode =
  | 'CLIENT_OVERLOADED'
  | 'CLOSED'
  | 'CONNECT_FAILED'
  | 'MESSAGE_TOO_LARGE'
  | 'NOT_CONNECTED'
  | 'PROTOCOL_MISMATCH'
  | 'REQUEST_TIMEOUT'

/**
 * 客户端本地失败；未产生线上响应，用 `code` 分支处理。
 *
 * 与线上错误（`request` 抛出的 {@link ProtocolError}）不同：
 * 本地错误不会发送给对端，也不参与线上错误码协商。
 *
 * @example
 * ```ts
 * try {
 *   const result = await client.request('demo.echo', {})
 * } catch (error) {
 *   if (error instanceof DesktopClientError && error.code === 'REQUEST_TIMEOUT') {
 *     // 本地超时；对端可能仍在处理，不要盲目重试业务操作
 *   }
 * }
 * ```
 */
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
