import type { App } from 'vue'

import type { ErrorRuntime } from './core'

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
