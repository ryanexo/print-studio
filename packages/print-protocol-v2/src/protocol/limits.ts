import { integer, record } from './decode.js'

/** 握手中公布的通信预算。 */
export interface WireLimits {
  maxInFlightRequests: number
  maxMessageBytes: number
}

/** 服务端通信预算。 */
export interface ServiceLimits {
  maxConnections: number
  maxGlobalInFlightRequests: number
  maxInFlightRequests: number
  maxMessageBytes: number
  maxMethodInFlightRequests: number
  maxSendBufferBytes: number
}

/** 默认通信预算。 */
export const DEFAULT_SERVICE_LIMITS: Readonly<ServiceLimits> = Object.freeze({
  maxConnections: 100,
  maxGlobalInFlightRequests: 256,
  maxInFlightRequests: 32,
  maxMessageBytes: 5 * 1024 * 1024,
  maxMethodInFlightRequests: 16,
  maxSendBufferBytes: 10 * 1024 * 1024,
})

/** 解析握手中的通信预算。 */
export function decodeWireLimits(value: unknown): WireLimits {
  const data = record(value)
  return {
    maxInFlightRequests: integer(data.maxInFlightRequests, 1, 65536),
    maxMessageBytes: integer(data.maxMessageBytes, 1, 2147483647),
  }
}
