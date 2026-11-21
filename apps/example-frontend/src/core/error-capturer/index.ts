import {
  installBrowserErrors,
  installVueErrors,
} from '@printstack/print-studio'

import type { ErrorCapturerContext } from './context'

/**
 * 装配应用级错误捕获：Vue 组件树错误与浏览器未捕获异常/未处理 rejection
 * 统一汇入错误运行时，展示策略由运行时规则与 report 决定。
 */
export function installAppErrorCapturer(context: ErrorCapturerContext): void {
  const disposeVueErrors = installVueErrors(context.app, context.errors)
  const disposeBrowserErrors = installBrowserErrors(context.errors)

  context.app.onUnmount(() => {
    disposeVueErrors()
    disposeBrowserErrors()
  })
}
