// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  desktopThemeChanged,
  desktopThemeKey,
  installDesktopTheme,
} from '../preload/desktop-theme'

describe('desktop window theme', () => {
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('applies stored and system themes and cleans up listeners', () => {
    let systemListener: (() => void) | undefined
    const system = {
      addEventListener: vi.fn((_event, listener) => {
        systemListener = listener
      }),
      matches: true,
      removeEventListener: vi.fn(),
    }
    vi.stubGlobal('matchMedia', () => system)
    const onChange = vi.fn()
    const dispose = installDesktopTheme(window, onChange)
    expect(document.documentElement.getAttribute('theme-mode')).toBe('dark')
    expect(onChange).toHaveBeenLastCalledWith('dark')

    localStorage.setItem(desktopThemeKey, 'invalid')
    window.dispatchEvent(new StorageEvent('storage', { key: desktopThemeKey }))
    expect(onChange).toHaveBeenLastCalledWith('dark')

    system.matches = false
    systemListener?.()
    expect(document.documentElement.getAttribute('theme-mode')).toBe('light')
    expect(onChange).toHaveBeenLastCalledWith('light')

    localStorage.setItem(desktopThemeKey, 'dark')
    window.dispatchEvent(new StorageEvent('storage', { key: desktopThemeKey }))
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(onChange).toHaveBeenLastCalledWith('dark')
    systemListener?.()
    expect(onChange).toHaveBeenLastCalledWith('dark')

    localStorage.setItem(desktopThemeKey, 'system')
    window.dispatchEvent(new Event(desktopThemeChanged))
    expect(document.documentElement.style.colorScheme).toBe('light')
    system.matches = true
    systemListener?.()
    expect(document.documentElement.getAttribute('theme-mode')).toBe('dark')

    dispose()
    localStorage.setItem(desktopThemeKey, 'light')
    window.dispatchEvent(new Event(desktopThemeChanged))
    expect(document.documentElement.getAttribute('theme-mode')).toBe('dark')
    expect(system.removeEventListener).toHaveBeenCalledOnce()
  })
})
