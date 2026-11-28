import type { ResponseError } from './envelope.ts'

/**
 * 核心线上错误码。
 *
 * 业务扩展可定义其他字符串错误码；新增核心错误码必须声明重试语义并同步文档登记。
 *
 * - `ALREADY_AUTHENTICATED`：会话已完成认证，重复认证被拒绝。
 * - `AUTHENTICATION_FAILED`：凭据校验失败。
 * - `AUTHENTICATION_REQUIRED`：方法要求认证而会话尚未认证。
 * - `HANDSHAKE_REQUIRED`：握手完成前发送了其他请求。
 * - `INTERNAL_ERROR`：服务端内部故障；细节不在线上暴露，仅可本地诊断。
 * - `INVALID_PARAMS`：参数未通过方法契约校验。
 * - `INVALID_REQUEST`：帧结构非法或当前状态不允许该请求。
 * - `METHOD_NOT_FOUND`：方法或事件未注册、未协商或未授权。
 * - `PROTOCOL_MISMATCH`：协议版本或能力协商不一致。
 * - `REQUEST_CANCELLED`：请求在对端响应前被取消。
 * - `SERVER_BUSY`：服务端并发预算已满。
 */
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

/**
 * 可在线上交付的安全错误；宿主不得放入凭据或内部堆栈。
 *
 * 服务端在分派边界把可传递的失败表达为本类型；客户端 `request` 收到
 * 失败响应时也以本类型抛出，`code` 为对端返回的线上错误码。
 *
 * @example
 * ```ts
 * try {
 *   const result = await client.request('demo.echo', {})
 * } catch (error) {
 *   if (error instanceof ProtocolError && error.code === 'SERVER_BUSY') {
 *     await delay(error.retryAfterMs ?? 1000)
 *   }
 * }
 * ```
 */
export class ProtocolError extends Error {
  /**
   * 创建线上错误。
   *
   * @param code - 线上错误码；见 {@link ProtocolErrorCode}，扩展可使用自定义字符串码。
   * @param message - 随响应发送给对端的说明文本；不得包含内部堆栈、路径或凭据。
   * @param retryAfterMs - 建议对端等待重试的毫秒数。
   * @param retryable - 对端是否可以重试。
   */
  constructor(
    readonly code: string,
    message = code,
    readonly retryAfterMs?: number,
    readonly retryable?: boolean,
  ) {
    super(message)
  }

  /**
   * 转换为可放入失败响应 `error` 字段的线上结构。
   *
   * @returns 错误码、消息与可选的重试等待毫秒数。
   */
  toWire(): ResponseError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      retryAfterMs: this.retryAfterMs,
    }
  }
}
