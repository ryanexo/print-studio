import type { DesktopThemeMode } from '@/shared/preferences'

import { isDesktopThemeMode } from '@/shared/preferences'

/** 管理持久化的主题偏好并发布已提交的更改。 */
export function createPreferenceService(options: {
  onError(error: unknown): void
  publish(theme: DesktopThemeMode): void
  store: {
    load(): DesktopThemeMode | undefined
    save(theme: DesktopThemeMode): void
  }
}) {
  let saved = options.store.load()

  function set(value: unknown): DesktopThemeMode {
    if (!isDesktopThemeMode(value)) {
      throw new Error('Invalid desktop theme')
    }
    if (saved !== value) {
      options.store.save(value)
      saved = value
      try {
        options.publish(value)
      } catch (error) {
        options.onError(error)
      }
    }
    return value
  }

  return {
    current(): DesktopThemeMode {
      return saved ?? 'light'
    },
    initialize(legacy: unknown): DesktopThemeMode {
      if (legacy !== undefined && !isDesktopThemeMode(legacy)) {
        throw new Error('Invalid desktop theme')
      }
      if (saved === undefined) {
        return set(legacy ?? 'light')
      }
      return saved
    },
    set,
  }
}
