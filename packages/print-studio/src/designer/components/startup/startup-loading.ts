import type { StartupStage } from '../../types'
import type { LoadingViewOptions } from './startup-loading-view'

import { playLoadingExit } from './startup-loading-motion'
import { mountLoadingView } from './startup-loading-view'

/** 加载视图与重试生命周期的配置。 */
interface StartupLoadingOptions extends LoadingViewOptions {
  onRetryError?: (error: unknown) => Promise<void> | void
}

/** 管理加载页的阶段、退场动画和重试状态。 */
export function createStartupLoading(
  parent: HTMLElement,
  { onRetry, onRetryError = console.error, ...options }: StartupLoadingOptions,
) {
  const startedAt = performance.now()
  const lifetime = new AbortController()
  const { signal } = lifetime
  let stage: StartupStage = 'modules'
  let failed = false
  let retrying = false
  let dismissal: Promise<void> | undefined

  const view = mountLoadingView(parent, {
    ...options,
    onRetry: onRetry ? retry : undefined,
  })
  refresh()

  function refresh(): void {
    view.update(stage, failed)
  }

  function showStage(nextStage: StartupStage): void {
    if (signal.aborted || failed) {
      return
    }

    stage = nextStage
    refresh()
  }

  function fail(): void {
    if (signal.aborted) {
      return
    }

    failed = true
    refresh()
  }

  async function retry(): Promise<void> {
    if (signal.aborted || !failed || retrying) {
      return
    }

    retrying = true
    view.setRetryPending(true)
    try {
      await onRetry?.()
    } catch (error) {
      try {
        await onRetryError(error)
      } catch (reportError) {
        console.error(reportError)
      }
    } finally {
      retrying = false
      view.setRetryPending(false)
    }
  }

  function dismiss(): Promise<void> {
    dismissal ??= playLoadingExit(view.element, startedAt, signal)
    return dismissal
  }

  function dispose(): void {
    if (signal.aborted) {
      return
    }

    lifetime.abort()
    view.dispose()
  }

  return { dismiss, dispose, fail, refresh, showStage }
}
