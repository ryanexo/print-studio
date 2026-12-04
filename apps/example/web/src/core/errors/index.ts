import type { App } from 'vue'

import type { VueErrorContext } from './types/capturer'

import { createErrorCapturer } from './capturer'
import { createErrorHandler } from './handler'

export { extractErrorMessage } from './utils'

export function startErrorCapture(
  app: App,
  notifyError: (message: string) => void,
): void {
  const errorHandler = createErrorHandler(notifyError)
  const errorCapturer = createErrorCapturer(errorHandler)
  const previousHandler = app.config.errorHandler

  const onVueError: NonNullable<App['config']['errorHandler']> = (
    error,
    instance,
    info,
  ) => {
    const context: VueErrorContext = {
      file: instance?.$options?.__file,
      name: instance?.$options?.__name,
      source: 'vue',
      timestamp: Date.now(),
      timing: info,
    }
    if (errorCapturer.capture(error, context)) {
      return
    }

    if (previousHandler) {
      previousHandler(error, instance, info)
    } else {
      console.error('[未处理的异常]', context, error)
    }
  }

  const onRuntimeError = (event: ErrorEvent) => {
    const handled = errorCapturer.capture(event.error ?? event.message, {
      column: event.colno || undefined,
      file: event.filename || undefined,
      line: event.lineno || undefined,
      promise: false,
      source: 'runtime',
      timestamp: Date.now(),
    })
    if (handled) {
      event.preventDefault()
    }
  }

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const handled = errorCapturer.capture(event.reason, {
      promise: true,
      source: 'runtime',
      timestamp: Date.now(),
    })
    if (handled) {
      event.preventDefault()
    }
  }

  app.config.errorHandler = onVueError
  window.addEventListener('error', onRuntimeError)
  window.addEventListener('unhandledrejection', onUnhandledRejection)

  app.onUnmount(() => {
    window.removeEventListener('error', onRuntimeError)
    window.removeEventListener('unhandledrejection', onUnhandledRejection)
    if (app.config.errorHandler === onVueError) {
      app.config.errorHandler = previousHandler
    }
  })
}
