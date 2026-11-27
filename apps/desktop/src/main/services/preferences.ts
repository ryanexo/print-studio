import type {
  DesktopThemeMode,
  LoggingPreferences,
  PrintPreferences,
} from '@/shared/preferences'

import {
  DEFAULT_PRINT_PREFERENCES,
  isDesktopThemeMode,
  isPrintPreferences,
} from '@/shared/preferences'

/** 保存于偏好存储的桌面配置。 */
export interface StoredPreferences {
  logging?: LoggingPreferences
  print?: PrintPreferences
  theme?: DesktopThemeMode
  trayEnabled?: boolean
}

/** 管理持久化的桌面偏好并发布已提交的主题更改。 */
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
  let logging = stored?.logging
  let trayEnabled = stored?.trayEnabled ?? false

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
    /** 读取已保存的日志配置；未配置时由宿主提供默认目录。 */
    logging() {
      return logging && { ...logging }
    },
    /** 读取打印执行偏好；省略的字段使用默认值。 */
    printPreferences(): PrintPreferences {
      return { ...DEFAULT_PRINT_PREFERENCES, ...print }
    },
    set,
    /** 保存已验证的日志配置。 */
    setLogging(value: LoggingPreferences): void {
      options.store.save({ logging: value })
      logging = { ...value }
    },
    setPrint,
    /** 保存托盘偏好。 */
    setTrayEnabled(value: boolean): void {
      options.store.save({ trayEnabled: value })
      trayEnabled = value
    },
    /** 读取托盘偏好。 */
    trayEnabled: () => trayEnabled,
  }
}
