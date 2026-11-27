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

/** 桌面应用使用的默认打印限制。 */
export const DEFAULT_PRINT_LIMITS: Readonly<PrintLimits> = Object.freeze({
  maxCopies: 100,
  maxJobBytes: 5 * 1024 * 1024,
  maxJobs: 500,
  maxPages: 500,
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

/** 将开发者配置与默认打印限制合并并校验。 */
export function resolvePrintLimits(
  limits: Partial<PrintLimits> = {},
): PrintLimits {
  return decodePrintLimits({ ...DEFAULT_PRINT_LIMITS, ...limits })
}
