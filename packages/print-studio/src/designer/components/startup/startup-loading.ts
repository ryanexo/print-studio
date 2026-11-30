import { watchEffect } from 'vue'

import type { StartupStage } from '../../types'

import { trans } from '../../../locales/runtime'
import { playLoadingExit, waitForLoadingPaint } from './startup-loading-motion'
import { mountLoadingView } from './startup-loading-view'

const STAGE_PROGRESS: Record<StartupStage, number> = {
  designer: 60,
  modules: 10,
  ready: 100,
  workspace: 95,
}

export function createStartupLoading(
  parent: HTMLElement,
  fullscreen = false,
  onRetry?: () => Promise<void> | void,
  classPrefix?: string,
) {
  const startedAt = performance.now()
  const lifetime = new AbortController()
  const { signal } = lifetime
  let stage: StartupStage = 'modules'
  let failed = false
  let dismissal: Promise<void> | undefined

  const view = mountLoadingView(parent, fullscreen, onRetry, classPrefix)
  const stopViewSync = watchEffect(syncView)

  function syncView(): void {
    view.update({
      failed,
      hint: trans('app.startup.hint'),
      percentage: STAGE_PROGRESS[stage],
      productName: trans('app.startup.productName'),
      retry: trans(fullscreen ? 'app.app.reloadButton' : 'app.startup.retry'),
      status: trans(failed ? 'app.startup.failed' : `app.startup.${stage}`),
    })
  }

  async function showStage(nextStage: StartupStage): Promise<void> {
    if (signal.aborted) {
      return
    }

    stage = nextStage
    syncView()
    await waitForLoadingPaint(signal)
  }

  function fail(): void {
    if (signal.aborted) {
      return
    }

    failed = true
    syncView()
  }

  function dismiss(): Promise<void> {
    if (signal.aborted) {
      return Promise.resolve()
    }

    dismissal ??= finishDismissal()
    return dismissal
  }

  async function finishDismissal(): Promise<void> {
    try {
      await playLoadingExit(view.element, startedAt, signal)
      dispose()
    } finally {
      dismissal = undefined
    }
  }

  function dispose(): void {
    if (signal.aborted) {
      return
    }

    lifetime.abort()
    stopViewSync()
    view.dispose()
  }

  return { dismiss, dispose, fail, showStage }
}
