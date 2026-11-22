/** 创建 {@link DesignerException} 的选项。 */
export interface DesignerExceptionOptions {
  /** 根因（可选），保留原始错误与堆栈。 */
  cause?: unknown
  /** 机器码（可选），如 `'document.invalid'`，便于上报聚合与测试断言。 */
  code?: string
  /** 面向开发者的补充信息（作为 `message`）；缺省时与 `userMessage` 相同。 */
  detail?: string
}

/**
 * 设计器领域异常：领域操作失败时抛出，`userMessage` 直接展示给使用者，
 * `message` / `cause` / `code` 留给开发者定位问题。
 *
 * 异常分层约定：契约违反（非法入参等编程错误）直接裸抛 `Error` 快速失败；
 * 预期内的业务分支（如「无可撤销操作」）以返回值表达，二者均不使用本异常。
 *
 * @example
 * ```ts
 * throw new DesignerException('页边距不合法', { code: 'page.invalid-margins' })
 * ```
 */
export class DesignerException extends Error {
  /** 机器码（可选），用于上报聚合与测试断言。 */
  readonly code?: string
  /** 面向使用者的文案，全局兜底提示直接展示。 */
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

/** 判断错误是否为 {@link DesignerException}，全局兜底据此决定是否直接展示 `userMessage`。 */
export function isDesignerException(
  error: unknown,
): error is DesignerException {
  return error instanceof DesignerException
}

/** 把 unknown 错误转为可展示文本：`Error` 取 `message`，其余转字符串。 */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}
