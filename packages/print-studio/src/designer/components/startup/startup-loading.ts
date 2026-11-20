import { h, ref, render, watchEffect } from 'vue'

import type { StartupStage } from '@/designer/types'

import './startup-loading.css'
import StartupLoadingView from './startup-loading-view.vue'

export type { StartupStage } from '@/designer/types'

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
  isFullscreen = false,
  onRetry?: () => Promise<void> | void,
) {
  const startedAt = performance.now()
  const owner = parent.ownerDocument
  const loading = owner.createElement('div')
  loading.className = 'startup-loading'

  if (isFullscreen) {
    loading.classList.add('startup-loading--fullscreen')
  }

  const currentStage = ref<StartupStage>('modules')
  const hasFailed = ref(false)
  let isDisposed = false
  let animation: Animation | undefined
  const stopViewSync = watchEffect(
    () => {
      render(
        h(StartupLoadingView, {
          hasFailed: hasFailed.value,
          onRetry,
          percentage: stages[currentStage.value],
          stage: currentStage.value,
        }),
        loading,
      )
    },
    { flush: 'sync' },
  )
  parent.append(loading)

  async function showStage(stage: StartupStage): Promise<void> {
    if (isDisposed) {
      return
    }

    currentStage.value = stage

    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0)
      })
    })
  }

  function dispose(): void {
    if (isDisposed) {
      return
    }

    isDisposed = true
    animation?.cancel()
    stopViewSync()
    render(null, loading)
    loading.remove()
  }

  async function dismiss(): Promise<void> {
    if (isDisposed) {
      return
    }

    const remainingDuration =
      MINIMUM_LOADING_DURATION_MS - (performance.now() - startedAt)

    if (remainingDuration > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, remainingDuration)
      })
    }
    if (isDisposed) {
      return
    }

    loading.inert = true

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animation = loading.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 360,
        easing: 'ease-in-out',
        fill: 'forwards',
      })
      await animation.finished.catch((error: unknown) => {
        if (!isDisposed) {
          throw error
        }
      })
    }

    dispose()
  }

  function fail(): void {
    if (isDisposed) {
      return
    }

    hasFailed.value = true
  }

  return { dismiss, dispose, fail, showStage }
}
