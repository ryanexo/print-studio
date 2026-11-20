import { usePreferredDark, usePreferredReducedMotion } from '@vueuse/core'
import { nextTick, onScopeDispose, watch } from 'vue'

import type { ThemeMode } from '@/designer/stores/types'

/** 所有弹层挂载在当前文档中，与设计器共享 TDesign 的主题基线。 */
export function useTheme(
  mode: () => ThemeMode,
  capture: (error: unknown) => unknown,
): void {
  const prefersDark = usePreferredDark()
  const reducedMotion = usePreferredReducedMotion()
  let transition: undefined | ViewTransition
  let revision = 0
  let disposed = false

  function applyTheme(theme: 'dark' | 'light'): void {
    document.documentElement.setAttribute('theme-mode', theme)
    document.documentElement.dataset.theme =
      theme === 'dark' ? 'dark' : 'daylight-blue'
    document.documentElement.style.colorScheme = theme
  }

  async function waitForSnapshot(active: ViewTransition): Promise<boolean> {
    try {
      await active.ready
      return true
    } catch (error) {
      // 浏览器在跳过快照时会拒绝 ready；主题更新仍会完成。
      if (
        error instanceof DOMException &&
        (error.name === 'AbortError' || error.name === 'InvalidStateError')
      ) {
        return false
      }
      throw error
    }
  }

  async function revealTheme(
    theme: 'dark' | 'light',
    initial: boolean,
  ): Promise<void> {
    const currentRevision = ++revision
    transition?.skipTransition()
    if (
      initial ||
      !document.startViewTransition ||
      reducedMotion.value === 'reduce'
    ) {
      document.documentElement.classList.remove('theme-transition--active')
      transition = undefined
      applyTheme(theme)
      return
    }

    const root = document.documentElement
    root.classList.add('theme-transition--active')
    const active = document.startViewTransition(async () => {
      if (disposed || currentRevision !== revision) {
        return
      }
      applyTheme(theme)
      // 等待 Vue 和标尺的主题属性观察器更新后捕获新画面。
      await nextTick()
    })
    transition = active
    let animation: Animation | undefined

    try {
      const snapshotReady = await waitForSnapshot(active)
      if (!snapshotReady || disposed || currentRevision !== revision) {
        return
      }
      const radius = Math.hypot(window.innerWidth, window.innerHeight)
      animation = root.animate(
        {
          clipPath: [
            'circle(0px at 0% 100%)',
            `circle(${radius}px at 0% 100%)`,
          ],
        },
        {
          duration: 600,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          fill: 'both',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    } finally {
      try {
        await active.finished
      } finally {
        animation?.cancel()
        if (currentRevision === revision) {
          root.classList.remove('theme-transition--active')
          transition = undefined
        }
      }
    }
  }

  watch(
    () => {
      const theme = mode()
      if (theme === 'system') {
        return prefersDark.value ? 'dark' : 'light'
      }
      return theme
    },
    (theme, previous) => {
      void revealTheme(theme, previous === undefined).catch(capture)
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    disposed = true
    revision += 1
    transition?.skipTransition()
    document.documentElement.classList.remove('theme-transition--active')
  })
}
