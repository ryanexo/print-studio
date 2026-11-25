import { installDesktopTheme } from '../renderer/desktop-theme'

if (document.readyState === 'loading') {
  document.addEventListener(
    'DOMContentLoaded',
    () => installDesktopTheme(window),
    {
      once: true,
    },
  )
} else {
  installDesktopTheme(window)
}
