import {
  DEFAULT_DESKTOP_THEME_MODE,
  isDesktopThemeMode,
} from '../shared/preferences'

export const desktopThemeKey = 'print-studio:theme-mode'
export const desktopThemeChanged = 'desktop-theme-changed'

/** 将桌面主题偏好应用到当前窗口，并监听偏好及系统外观变化。 */
export function installDesktopTheme(
  view: Window,
  onChange?: (theme: 'dark' | 'light') => void,
): () => void {
  const system = view.matchMedia('(prefers-color-scheme: dark)')

  function apply(): void {
    const stored = view.localStorage.getItem(desktopThemeKey)
    const mode = isDesktopThemeMode(stored)
      ? stored
      : DEFAULT_DESKTOP_THEME_MODE
    const dark = mode === 'dark' || (mode === 'system' && system.matches)
    const theme = dark ? 'dark' : 'light'
    const root = view.document.documentElement
    root.setAttribute('theme-mode', theme)
    root.dataset.theme = dark ? 'dark' : 'daylight-blue'
    root.style.colorScheme = theme
    onChange?.(theme)
  }

  function onStorage(event: StorageEvent): void {
    if (event.key === desktopThemeKey || event.key === null) {
      apply()
    }
  }

  apply()
  view.addEventListener('storage', onStorage)
  view.addEventListener(desktopThemeChanged, apply)
  system.addEventListener('change', apply)
  return () => {
    view.removeEventListener('storage', onStorage)
    view.removeEventListener(desktopThemeChanged, apply)
    system.removeEventListener('change', apply)
  }
}
