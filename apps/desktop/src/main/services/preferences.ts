import type {
  CloseBehavior,
  DesktopThemeMode,
  GeneralPreferences,
  LoggingPreferences,
  PrintPreferences,
} from '../../shared/preferences'
import type { PreferenceRepository } from '../core/settings'

import {
  DEFAULT_DESKTOP_THEME_MODE,
  DEFAULT_JOB_RETENTION_DAYS,
  DEFAULT_PRINT_PREFERENCES,
  isDesktopThemeMode,
  isPrintPreferences,
} from '../../shared/preferences'

/** 管理持久化的桌面偏好并发布已提交的主题更改。 */
export function createPreferenceService(options: {
  onError(error: unknown): void
  publish(theme: DesktopThemeMode): void
  store: PreferenceRepository
}) {
  const stored = options.store.load()
  let theme = stored?.theme
  let print = stored?.print
  let logging = stored?.logging
  let trayEnabled = stored?.trayEnabled ?? true
  let closeBehavior: CloseBehavior = stored?.closeBehavior ?? 'ask'
  let jobRetentionDays = stored?.jobRetentionDays ?? DEFAULT_JOB_RETENTION_DAYS
  const logDirectories = new Set(stored?.logDirectories)
  if (logging?.directory) {
    logDirectories.add(logging.directory)
  }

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
      print.maxPages === next.maxPages &&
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
    /** 读取当前关闭行为。 */
    closeBehavior: () => closeBehavior,
    current(): DesktopThemeMode {
      return theme ?? DEFAULT_DESKTOP_THEME_MODE
    },
    initialize(legacy: unknown): DesktopThemeMode {
      if (legacy !== undefined && !isDesktopThemeMode(legacy)) {
        throw new Error('Invalid desktop theme')
      }
      if (theme === undefined) {
        return set(legacy ?? DEFAULT_DESKTOP_THEME_MODE)
      }
      return theme
    },
    /** 读取任务历史保留天数。 */
    jobRetentionDays: () => jobRetentionDays,
    /** 返回曾配置的日志目录，供重置清理。 */
    logDirectories: () => [...logDirectories],
    /** 读取已保存的日志配置；未配置时由宿主提供默认目录。 */
    logging() {
      return logging && { ...logging }
    },
    /** 读取打印执行偏好；省略的字段使用默认值。 */
    printPreferences(): PrintPreferences {
      return { ...DEFAULT_PRINT_PREFERENCES, ...print }
    },
    set,
    /** 保存已验证的任务历史保留天数。 */
    setJobRetentionDays(value: number): void {
      options.store.save({ jobRetentionDays: value })
      jobRetentionDays = value
    },
    /** 保存已验证的日志配置。 */
    setLogging(value: LoggingPreferences): void {
      options.store.save({
        logDirectories: [...new Set([...logDirectories, value.directory])],
        logging: value,
      })
      logDirectories.add(value.directory)
      logging = { ...value }
    },
    setPrint,
    /** 一次保存关闭行为和托盘偏好中的所有变更。 */
    setWindowPreferences(
      change: Partial<
        Pick<GeneralPreferences, 'closeBehavior' | 'trayEnabled'>
      >,
    ): void {
      options.store.save(change)
      closeBehavior = change.closeBehavior ?? closeBehavior
      trayEnabled = change.trayEnabled ?? trayEnabled
    },
    /** 读取托盘偏好。 */
    trayEnabled: () => trayEnabled,
  }
}
