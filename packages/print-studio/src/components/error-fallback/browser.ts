import type { ErrorRuntime } from './core'

import { isSilentException } from './exceptions/SilentException'

/** {@link installBrowserErrors} 的选项。 */
export interface BrowserErrorOptions {
  /** 是否同时捕获资源加载错误；缺省只捕获脚本错误与 Promise 拒绝。 */
  captureResources?: boolean
  /** 是否阻止浏览器对错误的默认处理；静默异常始终阻止。 */
  suppressDefault?: boolean
  /** 监听的 `window`；缺省为 `globalThis.window`。 */
  target?: Window
}

/**
 * 将 `window` 的脚本错误与未处理的 Promise 拒绝汇入错误运行时。
 *
 * @param runtime - 错误运行时。
 * @param options - 监听目标与捕获范围配置。
 * @returns 卸载函数，移除事件监听。
 *
 * @example
 * ```ts
 * const dispose = installBrowserErrors(runtime)
 * ```
 */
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
