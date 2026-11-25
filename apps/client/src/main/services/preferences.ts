import type { DesktopThemeMode, PrintPreferences } from '@/shared/preferences'

import {
  DEFAULT_PRINT_PREFERENCES,
  isDesktopThemeMode,
  isPrintPreferences,
} from '@/shared/preferences'

/** 保存于偏好存储的主题和打印配置。 */
export interface StoredPreferences {
  print?: PrintPreferences
  theme?: DesktopThemeMode
}

/** 管理持久化的主题与打印偏好并发布已提交的更改。 */
export function createPreferenceService(options: {
  onError(error: unknown): void
  publish(theme: DesktopThemeMode): void
  store: {
    load(): StoredPreferences | undefined
    save(patch: StoredPreferences): void
  }
}) {
  const stored = options.store.load()
  let theme = stored?.theme
  let print = stored?.print

  function set(value: unknown): DesktopThemeMode {
    if (!isDesktopThemeMode(value)) {
      throw new Error('Invalid desktop theme')
    }
    if (theme !== value) {
      options.store.save({ theme: value })
      theme = value
      try {
        options.publish(value)
      } catch (error) {
        options.onError(error)
      }
    }
    return value
  }

  function setPrint(value: unknown): PrintPreferences {
    if (!isPrintPreferences(value)) {
      throw new Error('Invalid print preferences')
    }
    const next: PrintPreferences = { ...value }
    const unchanged =
      print !== undefined &&
      print.renderTimeoutMs === next.renderTimeoutMs &&
      print.submitTimeoutMs === next.submitTimeoutMs &&
      print.warningPolicy === next.warningPolicy
    if (!unchanged) {
      options.store.save({ print: next })
      print = next
    }
    return next
  }

  return {
    current(): DesktopThemeMode {
      return theme ?? 'light'
    },
    initialize(legacy: unknown): DesktopThemeMode {
      if (legacy !== undefined && !isDesktopThemeMode(legacy)) {
        throw new Error('Invalid desktop theme')
      }
      if (theme === undefined) {
        return set(legacy ?? 'light')
      }
      return theme
    },
    /** 读取打印执行偏好；省略的字段使用默认值。 */
    printPreferences(): PrintPreferences {
      return { ...DEFAULT_PRINT_PREFERENCES, ...print }
    },
    set,
    setPrint,
  }
}
