import { isDesktopThemeMode } from '../shared/preferences'
import {
  desktopThemeChanged,
  desktopThemeKey,
  installDesktopTheme,
} from './desktop-theme'
import { createPreloadIpc } from './ipc'

/** 为窗口安装主题，并从主进程同步已保存的偏好。 */
export function installPreloadTheme(
  role: 'dialog' | 'page' | 'workspace',
  onChange?: (theme: 'dark' | 'light') => void,
): void {
  const ipc = createPreloadIpc()
  const legacy = window.localStorage.getItem(desktopThemeKey)
  let version = 0
  let disposed = false

  function apply(mode: 'dark' | 'light' | 'system'): void {
    window.localStorage.setItem(desktopThemeKey, mode)
    window.dispatchEvent(new Event(desktopThemeChanged))
  }

  const off = ipc.subscribe('preference:theme-changed', (mode) => {
    version++
    apply(mode)
  })
  const startVersion = version
  const loaded =
    role === 'workspace'
      ? ipc.invoke(
          'preference:initialize-theme',
          isDesktopThemeMode(legacy) ? legacy : undefined,
        )
      : ipc.invoke('preference:get-theme')
  void loaded.then(
    (mode) => {
      if (!disposed && version === startVersion) {
        apply(mode)
      }
    },
    (error: unknown) => console.error('Failed to load desktop theme', error),
  )

  let disposeTheme: (() => void) | undefined
  function start(): void {
    if (!disposed) {
      disposeTheme = installDesktopTheme(window, onChange)
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true })
  } else {
    start()
  }
  window.addEventListener(
    'unload',
    () => {
      disposed = true
      document.removeEventListener('DOMContentLoaded', start)
      disposeTheme?.()
      off()
    },
    { once: true },
  )
}
