import type { App } from 'vue'

import type { ErrorRuntime } from './core'

export function installVueErrors(app: App, runtime: ErrorRuntime): () => void {
  const previous = app.config.errorHandler

  async function onError(
    ...parameters: Parameters<NonNullable<App['config']['errorHandler']>>
  ) {
    const [error, instance, info] = parameters

    const result = await runtime.capture(error, { source: 'vue', info })

    if (!result.handled && previous) {
      try {
        await previous(error, instance, info)
      } catch (failure) {
        void runtime.capture(failure, { source: 'vue.previous-handler', info })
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
