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

type BrowserErrorSource =
  'browser.error' | 'browser.rejection' | 'browser.resource'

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
  return listenBrowserErrors((error, source) => {
    void runtime.capture(error, { source })
  }, options)
}

/**
 * 监听指定窗口的浏览器异常，并将异常和来源交给回调。
 *
 * @param report - 接收异常和来源的回调。
 * @param options - 监听目标、捕获范围和默认报告策略。
 * @returns 移除浏览器事件监听的函数。
 * @example
 * ```ts
 * const dispose = listenBrowserErrors((error) => onError(error), { target })
 * ```
 */
export function listenBrowserErrors(
  report: (error: unknown, source: BrowserErrorSource) => void,
  options: BrowserErrorOptions = {},
): () => void {
  const target = options.target ?? globalThis.window

  if (!target) {
    return function dispose() {}
  }

  function capture(event: Event, error: unknown, source: BrowserErrorSource) {
    if (options.suppressDefault || isSilentException(error)) {
      event.preventDefault()
    }
    report(error, source)
  }

  function onError(event: Event) {
    if (
      'error' in event &&
      'message' in event &&
      typeof event.message === 'string'
    ) {
      capture(event, event.error ?? new Error(event.message), 'browser.error')
    } else if (options.captureResources) {
      capture(event, event, 'browser.resource')
    }
  }

  function onRejection(event: PromiseRejectionEvent) {
    capture(event, event.reason, 'browser.rejection')
  }

  target.addEventListener('error', onError, true)
  target.addEventListener('unhandledrejection', onRejection)

  return function dispose() {
    target.removeEventListener('error', onError, true)
    target.removeEventListener('unhandledrejection', onRejection)
  }
}
