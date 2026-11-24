import { integer, record } from './decode.js'

/** 宿主打印队列执行的资源限制。 */
export interface PrintLimits {
  /** 一次打印的最大份数。 */
  maxCopies: number
  /** 序列化后单条打印请求的最大字节数。 */
  maxJobBytes: number
  /** 队列中保留的最大任务数，包含已完成任务。 */
  maxJobs: number
  /** 单个模板允许的最大页面数。 */
  maxPages: number
}

/** 服务端执行的连接限制和宿主声明的打印限制。 */
export interface ServiceLimits {
  /** 同时存在的连接数，包括未认证连接。 */
  maxConnections: number
  /** 单条连接同时处理的最大请求数；超出时新请求返回 `SERVER_BUSY`，连接保持。 */
  maxInFlightRequests: number
  /** 单条传入消息的最大 UTF-8 字节数。 */
  maxMessageBytes: number
  /** 单个配对码下，每个网页来源允许的错误配对次数。 */
  maxPairingAttempts: number
  /** 宿主提供时，打印队列使用的限制。 */
  print?: PrintLimits
}

/** 桌面应用使用的默认打印限制。 */
export const DEFAULT_PRINT_LIMITS: Readonly<PrintLimits> = Object.freeze({
  maxCopies: 100,
  maxJobBytes: 5 * 1024 * 1024,
  maxJobs: 500,
  maxPages: 500,
})

/** 桌面服务默认连接限制。 */
export const DEFAULT_SERVICE_LIMITS: Readonly<Omit<ServiceLimits, 'print'>> =
  Object.freeze({
    maxConnections: 100,
    maxInFlightRequests: 32,
    maxMessageBytes: 5 * 1024 * 1024,
    maxPairingAttempts: 5,
  })

/** 解码完整打印限制。 */
export function decodePrintLimits(value: unknown): PrintLimits {
  const limits = record(value)
  return {
    maxCopies: integer(limits.maxCopies, 1),
    maxJobBytes: integer(limits.maxJobBytes, 1),
    maxJobs: integer(limits.maxJobs, 1),
    maxPages: integer(limits.maxPages, 1),
  }
}

/** 解码完整服务限制。 */
export function decodeServiceLimits(value: unknown): ServiceLimits {
  const limits = record(value)
  return {
    maxConnections: integer(limits.maxConnections, 1),
    maxInFlightRequests: integer(limits.maxInFlightRequests, 1),
    maxMessageBytes: integer(limits.maxMessageBytes, 1, 2_147_483_647),
    maxPairingAttempts: integer(limits.maxPairingAttempts, 1),
    ...(limits.print === undefined
      ? {}
      : { print: decodePrintLimits(limits.print) }),
  }
}

/** 将开发者配置与默认打印限制合并并校验。 */
export function resolvePrintLimits(
  limits: Partial<PrintLimits> = {},
): PrintLimits {
  return decodePrintLimits({ ...DEFAULT_PRINT_LIMITS, ...limits })
}

/** 将开发者配置与默认连接限制合并并校验。 */
export function resolveServiceLimits(
  limits: Partial<ServiceLimits> = {},
): ServiceLimits {
  return decodeServiceLimits({ ...DEFAULT_SERVICE_LIMITS, ...limits })
}
