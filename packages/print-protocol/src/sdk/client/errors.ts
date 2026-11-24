import type { ProtocolErrorCode } from '../../protocol/errors.js'
import type { TransportClose } from '../../rpc/transport.js'

import { RpcClientError, RpcResponseError } from '../../rpc/client.js'

/** 客户端操作失败的 SDK 基类，例如未配对、连接超时或实例已释放。服务端显式拒绝使用其子类。 */
export class DesktopClientError extends Error {
  /** 连接因带原因的关闭而失败时，保存适配器还原的关闭原因。 */
  readonly close?: TransportClose

  constructor(
    message: string,
    options?: { cause?: unknown; close?: TransportClose },
  ) {
    super(message, options)
    this.close = options?.close
  }
}

/** 桌面打印服务明确拒绝请求时返回的 SDK 错误。用 `code` 做分支判断，`message` 用于提示或诊断。 */
export class DesktopClientResponseError extends DesktopClientError {
  /**
   * 表示来自桌面服务的失败响应。
   *
   * @param code - 服务端返回的协议错误码。
   * @param message - 服务端返回的错误说明。
   */
  constructor(
    readonly code: ProtocolErrorCode,
    message: string,
  ) {
    super(message)
  }
}

const messages = {
  alreadyPaired: 'Already paired',
  disconnected: 'Desktop client disconnected',
  disposed: 'Connection was disposed',
  invalidParams: 'Invalid request parameters',
  invalidResponse: 'Invalid desktop response',
  pairingRequired: 'Pairing required',
  protocolMismatch: 'Unsupported protocol version',
  timeout: 'Request timed out',
  tooLarge: 'Request exceeds the message size limit',
  unavailable: 'Desktop client is unavailable',
}

/** SDK 本地连接错误的文案键，供自定义翻译函数使用；与服务器返回的协议错误码独立。 */
export type ConnectionMessage = keyof typeof messages

/** 返回内置连接错误文案。 */
export function defaultMessage(key: ConnectionMessage): string {
  return messages[key]
}

/** 建立传输失败时使用默认连接文案，保留底层异常用于诊断。 */
export class TransportUnavailable extends Error {}

/** 将 RPC 和传输错误转换为 SDK 公开错误。 */
export function toDesktopError(
  error: unknown,
  message: (key: ConnectionMessage) => string,
): unknown {
  if (error instanceof RpcResponseError) {
    return new DesktopClientResponseError(error.code, error.message)
  }
  if (error instanceof RpcClientError) {
    return new DesktopClientError(message(error.code), {
      cause: error,
      close: error.close,
    })
  }
  if (error instanceof TransportUnavailable) {
    return new DesktopClientError(message('unavailable'), { cause: error })
  }
  return error
}
