/**
 * 诊断通道（模块级单例）：s-form 全部告警 / 错误的统一出口。
 *
 * - reportError：数据正确性问题（重复 field、未注册组件 / 布局、非法调用时序等），
 *   生产环境同样输出——这类问题静默远比白屏难排查
 * - reportWarning：开发期提示（重复注册覆盖、契约缺失等），仅开发环境输出
 *
 * 通道本身可整体替换（默认 console），业务侧可通过 setSFormDiagnostics
 * 接入统一日志采集 / 监控上报，实现与输出媒介解耦。
 */

/**
 * `s-form` 诊断输出通道契约，用于承接运行期错误与开发期告警。
 *
 * 默认实现输出至 `console`，可通过 {@link setSFormDiagnostics} 替换为自定义日志或监控上报通道。
 *
 * @example
 * ```ts
 * setSFormDiagnostics({
 *   error: (message) => logger.error(message),
 *   warn: (message) => logger.warn(message),
 * })
 * ```
 */
export interface SFormDiagnostics {
  /**
   * 输出严重错误（如数据正确性问题或非法调用时序），在全环境经 {@link reportError} 转发。
   *
   * @param message - 错误描述信息。
   */
  error(message: string): void
  /**
   * 输出开发期告警（如重复注册覆盖或插槽缺失），仅在开发环境经 {@link reportWarning} 转发。
   *
   * @param message - 告警描述信息。
   */
  warn(message: string): void
}

const consoleDiagnostics: SFormDiagnostics = {
  error(message) {
    console.error(`[s-form] ${message}`)
  },
  warn(message) {
    console.warn(`[s-form] ${message}`)
  },
}

let currentDiagnostics = consoleDiagnostics

export function setSFormDiagnostics(diagnostics: SFormDiagnostics): void {
  currentDiagnostics = diagnostics
}

/**
 * 恢复默认 console 通道（测试 / 运行时回退用）
 */
export function resetSFormDiagnostics(): void {
  currentDiagnostics = consoleDiagnostics
}

export function getSFormDiagnostics(): SFormDiagnostics {
  return currentDiagnostics
}

/**
 * 开发期提示：仅开发环境输出
 */
export function reportWarning(message: string): void {
  if (import.meta.env.DEV) {
    currentDiagnostics.warn(message)
  }
}

/**
 * 数据正确性错误：全环境输出，经可替换通道转发
 */
export function reportError(message: string): void {
  currentDiagnostics.error(message)
}
