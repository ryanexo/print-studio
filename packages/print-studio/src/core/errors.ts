export interface DesignerExceptionOptions {
  /** 根因（可选），保留原始错误与堆栈 */
  cause?: unknown
  /** 机器码（可选），如 'document.invalid'，便于上报聚合与测试断言 */
  code?: string
  /** 开发者向补充信息（作为 message）；缺省时与 userMessage 相同 */
  detail?: string
}

/** 设计器领域异常：全局兜底按 userMessage 提示使用者，message / cause 留给开发者 */
export class DesignerException extends Error {
  /** 机器码（可选） */
  readonly code?: string
  /** 面向使用者的文案（全局兜底的 toast 直接展示） */
  readonly userMessage: string

  constructor(userMessage: string, options: DesignerExceptionOptions = {}) {
    super(options.detail ?? userMessage, { cause: options.cause })
    this.name = 'DesignerException'
    this.userMessage = userMessage
    if (options.code !== undefined) {
      this.code = options.code
    }
  }
}

/** 类型守卫：全局兜底规则据此识别「需要给用户看文案」的领域异常 */
export function isDesignerException(
  error: unknown,
): error is DesignerException {
  return error instanceof DesignerException
}

/** 把 unknown 错误转成可展示文本（边界降级 UI / 日志共用） */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}
