import type { ErrorRuntime } from '@printstack/print-studio'
import type { App } from 'vue'

/**
 * 应用错误捕获装配上下文。
 */
export interface ErrorCapturerContext {
  app: App
  errors: ErrorRuntime
}
