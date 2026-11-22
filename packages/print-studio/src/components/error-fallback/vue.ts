import type { App } from 'vue'

import type { ErrorRuntime } from './core'

/**
 * 将 Vue 应用未捕获的组件错误汇入错误运行时：接管 `app.config.errorHandler`。
 *
 * 原有 errorHandler 会在错误未被规则处理时继续调用；卸载时恢复原 errorHandler。
 *
 * @param app - Vue 应用实例。
 * @param runtime - 错误运行时。
 * @returns 卸载函数，恢复原有 errorHandler。
 */
export function installVueErrors(app: App, runtime: ErrorRuntime): () => void {
  const previous = app.config.errorHandler

  async function onError(
    ...parameters: Parameters<NonNullable<App['config']['errorHandler']>>
  ) {
    const [error, instance, info] = parameters

    const result = await runtime.capture(error, { info, source: 'vue' })

    if (!result.handled && previous) {
      try {
        await previous(error, instance, info)
      } catch (failure) {
        void runtime.capture(failure, { info, source: 'vue.previous-handler' })
      }
    }
  }

  app.config.errorHandler = onError

  return function dispose() {
    if (app.config.errorHandler === onError) {
      app.config.errorHandler = previous
    }
  }
}
