import type { ErrorRuntime } from './core'

import { isSilentException } from './exceptions/SilentException'

export interface BrowserErrorOptions {
  captureResources?: boolean
  suppressDefault?: boolean
  target?: Window
}

export function installBrowserErrors(
  runtime: ErrorRuntime,
  options: BrowserErrorOptions = {},
): () => void {
  const target = options.target ?? globalThis.window

  if (!target) {
    return function dispose() {}
  }

  function onError(event: Event) {
    if ('error' in event) {
      if (options.suppressDefault || isSilentException(event.error)) {
        event.preventDefault()
      }

      void runtime.capture(event.error, { source: 'browser.error' })
    } else if (options.captureResources) {
      void runtime.capture(event, { source: 'browser.resource' })
    }
  }

  function onRejection(event: PromiseRejectionEvent) {
    if (options.suppressDefault || isSilentException(event.reason)) {
      event.preventDefault()
    }

    void runtime.capture(event.reason, { source: 'browser.rejection' })
  }

  target.addEventListener('error', onError, true)
  target.addEventListener('unhandledrejection', onRejection)

  return function dispose() {
    target.removeEventListener('error', onError, true)
    target.removeEventListener('unhandledrejection', onRejection)
  }
}
