import { ref, watchEffect } from 'vue'

import { trans } from '@/locales/runtime'

import './startup-loading.css'

export type StartupStage =
  'designer' | 'locale' | 'modules' | 'ready' | 'workspace'

const MINIMUM_LOADING_DURATION_MS = 1200

const stages: Record<StartupStage, number> = {
  designer: 60,
  locale: 80,
  modules: 10,
  ready: 100,
  workspace: 95,
}

function requireElement<ElementType extends Element>(
  parent: ParentNode,
  selector: string,
): ElementType {
  const element = parent.querySelector<ElementType>(selector)

  if (!element) {
    throw new Error(`Missing startup element: ${selector}`)
  }

  return element
}

function createStartupLoadingElements(isFullscreen: boolean) {
  const loading = document.createElement('div')
  loading.className = 'startup-loading'

  if (isFullscreen) {
    loading.classList.add('startup-loading--fullscreen')
  }

  loading.innerHTML = `
    <div class="startup-loading__content">
      <div class="startup-loading__mark" aria-hidden="true">P</div>
      <h1 class="startup-loading__title"></h1>
      <div class="startup-loading__status">
        <span role="status" aria-live="polite"></span>
        <span class="startup-loading__percentage">0%</span>
      </div>
      <progress class="startup-loading__progress" max="100" value="0"></progress>
      <div class="startup-loading__hint"></div>
      <button class="startup-loading__retry" type="button" hidden></button>
    </div>
  `
  const title = requireElement<HTMLElement>(loading, 'h1')
  const status = requireElement<HTMLElement>(loading, '[role="status"]')
  const progress = requireElement<HTMLProgressElement>(loading, 'progress')
  const percentage = requireElement<HTMLElement>(
    loading,
    '.startup-loading__percentage',
  )
  const hint = requireElement<HTMLElement>(loading, '.startup-loading__hint')
  const retry = requireElement<HTMLButtonElement>(loading, 'button')

  return { hint, loading, percentage, progress, retry, status, title }
}

export function createStartupLoading(
  parent: HTMLElement,
  isFullscreen = false,
) {
  const startedAt = performance.now()
  const { hint, loading, percentage, progress, retry, status, title } =
    createStartupLoadingElements(isFullscreen)
  const currentStage = ref<StartupStage>('modules')
  const hasFailed = ref(false)
  let isDisposed = false
  let animation: Animation | undefined
  const stopTextSync = watchEffect(
    () => {
      const productName = trans('app.startup.productName')
      title.textContent = productName
      hint.textContent = trans('app.startup.hint')
      status.textContent = trans(
        hasFailed.value
          ? 'app.startup.failed'
          : `app.startup.${currentStage.value}`,
      )
      progress.setAttribute('aria-label', productName)
      retry.textContent = trans('app.app.reloadButton')
    },
    { flush: 'sync' },
  )
  retry.addEventListener('click', () => window.location.reload())
  parent.append(loading)

  async function showStage(stage: StartupStage): Promise<void> {
    if (isDisposed) {
      return
    }

    const value = stages[stage]
    currentStage.value = stage
    progress.value = value
    percentage.textContent = `${value}%`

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
    stopTextSync()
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
    progress.hidden = true
    percentage.setAttribute('hidden', '')
    retry.hidden = false
  }

  return { dismiss, dispose, fail, showStage }
}
