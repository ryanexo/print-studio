/** 隔离宿主诊断回调，确保连接清理和协议响应继续执行。 */
export function createErrorReporter(onError?: (error: unknown) => void) {
  return function report(error: unknown): void {
    if (!onError) {
      console.error(error)
      return
    }
    try {
      onError(error)
    } catch (cause) {
      console.error(error, cause)
    }
  }
}
