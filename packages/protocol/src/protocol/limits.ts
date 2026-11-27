import { integer, record } from './decode.ts'

/** 握手中向对端公布的通信预算。 */
export interface WireLimits {
  /** 单连接允许的并发请求上限。 */
  maxInFlightRequests: number
  /** 单条消息允许的最大字节数；超出按协议违规处理。 */
  maxMessageBytes: number
}

/** 服务端通信预算；各字段在构造服务时校验并冻结。 */
export interface ServiceLimits {
  /** 同时接入的连接数上限。 */
  maxConnections: number
  /** 全部连接合计的在途请求上限，含核心方法。 */
  maxGlobalInFlightRequests: number
  /** 单连接在途请求上限。 */
  maxInFlightRequests: number
  /** 单条消息允许的最大字节数；超出按协议违规处理。 */
  maxMessageBytes: number
  /** 单个方法同时在途的请求数上限。 */
  maxMethodInFlightRequests: number
  /** 单连接发送缓冲的字节数上限；超出时适配器终止连接。 */
  maxSendBufferBytes: number
}

/**
 * 服务端通信预算默认值；可在服务选项 `limits` 中按字段覆盖。
 *
 * @example
 * ```ts
 * const server = new ProtocolServer({
 *   authenticate,
 *   limits: { maxConnections: 10 },
 * })
 * ```
 */
export const DEFAULT_SERVICE_LIMITS: Readonly<ServiceLimits> = Object.freeze({
  maxConnections: 100,
  maxGlobalInFlightRequests: 256,
  maxInFlightRequests: 32,
  maxMessageBytes: 5 * 1024 * 1024,
  maxMethodInFlightRequests: 16,
  maxSendBufferBytes: 10 * 1024 * 1024,
})

/**
 * 解析握手中对端公布的通信预算。
 *
 * @param value - 握手结果中的预算对象。
 * @returns 校验通过的预算。
 * @throws 校验失败时抛出 `RangeError`，由调用方转换为协议错误。
 * @example
 * ```ts
 * const limits = decodeWireLimits(handshakeResult.limits)
 * // limits.maxInFlightRequests、limits.maxMessageBytes 可约束本地并发
 * ```
 */
export function decodeWireLimits(value: unknown): WireLimits {
  const data = record(value)
  return {
    maxInFlightRequests: integer(data.maxInFlightRequests, 1, 65536),
    maxMessageBytes: integer(data.maxMessageBytes, 1, 2147483647),
  }
}
