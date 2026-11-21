import { watchEffect } from 'vue'

import type { StartupStage } from '@/designer/types'

import { trans } from '@/locales/runtime'

import { mountLoadingView } from './startup-loading-view'

const MINIMUM_LOADING_DURATION_MS = 1200

const stages: Record<StartupStage, number> = {
  designer: 60,
  locale: 80,
  modules: 10,
  ready: 100,
  workspace: 95,
}

export function createStartupLoading(
  parent: HTMLElement,
  fullscreen = false,
  onRetry?: () => Promise<void> | void,
) {
  const startedAt = performance.now()
  const view = mountLoadingView(parent, fullscreen, onRetry)
  let stage: StartupStage = 'modules'
  let failed = false
  let disposed = false
  let animation: Animation | undefined
  const stopViewSync = watchEffect(update)

  function update(): void {
    view.update({
      failed,
      hint: trans('app.startup.hint'),
      percentage: stages[stage],
      productName: trans('app.startup.productName'),
      retry: trans(fullscreen ? 'app.app.reloadButton' : 'app.startup.retry'),
      status: trans(failed ? 'app.startup.failed' : `app.startup.${stage}`),
    })
  }

  async function showStage(nextStage: StartupStage): Promise<void> {
    if (disposed) {
      return
    }
    stage = nextStage
    update()
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0)
      })
    })
  }

  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    animation?.cancel()
    stopViewSync()
    view.dispose()
  }

  async function dismiss(): Promise<void> {
    const remaining =
      MINIMUM_LOADING_DURATION_MS - (performance.now() - startedAt)
    if (remaining > 0 && !disposed) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, remaining)
      })
    }
    if (disposed) {
      return
    }
    view.element.inert = true
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animation = view.element.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 360,
        easing: 'ease-in-out',
        fill: 'forwards',
      })
      await animation.finished.catch((error: unknown) => {
        if (!disposed) {
          throw error
        }
      })
    }
    dispose()
  }

  function fail(): void {
    if (!disposed) {
      failed = true
      update()
    }
  }

  return { dismiss, dispose, fail, showStage }
}
