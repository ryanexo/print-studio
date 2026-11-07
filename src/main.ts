import { ref, watchEffect } from 'vue'

import { trans } from '@/locales/runtime'

import type { StartupStage } from './bootstrap'

const MINIMUM_LOADING_DURATION_MS = 1200

const loading = requireElement<HTMLElement>('#startup-loading')
const status = requireElement<HTMLElement>('[role="status"]', loading)
const progress = requireElement<HTMLProgressElement>('progress', loading)
const percentage = requireElement<HTMLElement>('[data-percentage]', loading)
const retry = requireElement<HTMLButtonElement>('button', loading)
const currentStage = ref<StartupStage>('modules')
const hasFailed = ref(false)

const stages: Record<StartupStage, number> = {
  designer: 60,
  locale: 80,
  modules: 10,
  ready: 100,
  workspace: 95,
}

function requireElement<ElementType extends Element>(
  selector: string,
  parent: ParentNode = document,
): ElementType {
  const element = parent.querySelector<ElementType>(selector)
  if (!element) {
    throw new Error(`Missing startup element: ${selector}`)
  }
  return element
}

async function showStage(stage: StartupStage): Promise<void> {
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

async function dismissLoading(): Promise<void> {
  loading.inert = true

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const animation = loading.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 360,
      easing: 'ease-in-out',
      fill: 'forwards',
    })
    await animation.finished
  }

  loading.remove()
}

async function start(): Promise<void> {
  const startedAt = performance.now()

  const title = requireElement<HTMLElement>('h1', loading)
  const hint = requireElement<HTMLElement>('[data-hint]', loading)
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

  try {
    await showStage('modules')
    const { createApp } = await import('./bootstrap')
    await createApp(showStage)
    await showStage('ready')

    const remainingDuration =
      MINIMUM_LOADING_DURATION_MS - (performance.now() - startedAt)
    if (remainingDuration > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, remainingDuration)
      })
    }

    await dismissLoading()
  } catch (error) {
    hasFailed.value = true
    progress.hidden = true
    percentage.hidden = true
    retry.hidden = false
    throw error
  } finally {
    stopTextSync()
  }
}

void start()
