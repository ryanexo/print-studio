import type {
  CloseBehavior,
  GeneralPreferences,
  LoggingPreferences,
} from '../../shared/preferences'

import { isCloseBehavior, isRetentionDays } from '../../shared/preferences'

/** 应用常规偏好，并将持久化与系统状态保持一致。 */
export function createGeneralPreferences(options: {
  logging: {
    apply(value: LoggingPreferences): void
    prepare(value: LoggingPreferences): LoggingPreferences
    settings(): LoggingPreferences
    writeFailed(): boolean
  }
  login: { current(): boolean | null; set(value: boolean): void }
  onError(message: string, error: unknown): void
  onJobRetentionChanged(): void
  store: {
    closeBehavior(): CloseBehavior
    jobRetentionDays(): number
    logging(): LoggingPreferences | undefined
    setJobRetentionDays(value: number): void
    setLogging(value: LoggingPreferences): void
    setWindowPreferences(
      change: Partial<
        Pick<GeneralPreferences, 'closeBehavior' | 'trayEnabled'>
      >,
    ): void
    trayEnabled(): boolean
  }
  tray: { enabled(): boolean; setEnabled(value: boolean): void }
}) {
  const { logging, login, onError, store, tray } = options
  try {
    logging.apply(logging.prepare(store.logging() ?? logging.settings()))
  } catch (error) {
    // 已保存的目录可能被移除或失去权限；不阻止客户端启动。
    onError('恢复日志配置失败', error)
  }
  try {
    tray.setEnabled(store.trayEnabled())
  } catch (error) {
    onError('恢复托盘失败', error)
  }

  /** 读取当前生效的常规设置。 */
  function current(): GeneralPreferences {
    return {
      closeBehavior: store.closeBehavior(),
      jobRetentionDays: store.jobRetentionDays(),
      launchAtLogin: login.current(),
      logging: logging.settings(),
      loggingWriteFailed: logging.writeFailed(),
      trayEnabled: tray.enabled(),
    }
  }

  /** 验证、持久化后再应用日志变更。 */
  function updateLogging(value: LoggingPreferences): void {
    try {
      const next = logging.prepare(value)
      store.setLogging(next)
      logging.apply(next)
    } catch (error) {
      onError('保存日志设置失败', error)
      throw error
    }
  }

  /** 应用托盘变更并保存窗口偏好；保存失败时恢复原托盘状态。 */
  function updateWindowPreferences(
    change: Parameters<typeof store.setWindowPreferences>[0],
  ): void {
    const previous = tray.enabled()
    const next = change.trayEnabled
    const trayChanged = next !== undefined && next !== previous
    if (trayChanged) {
      tray.setEnabled(next)
    }
    try {
      store.setWindowPreferences(change)
    } catch (error) {
      if (trayChanged) {
        try {
          tray.setEnabled(previous)
        } catch (rollbackError) {
          onError('恢复托盘状态失败', rollbackError)
        }
      }
      throw error
    }
  }

  return {
    current,
    /** 校验 IPC 变更并应用到对应宿主能力。 */
    set(change: unknown): GeneralPreferences {
      if (
        typeof change !== 'object' ||
        change === null ||
        !('kind' in change) ||
        !('value' in change)
      ) {
        throw new Error('无效的常规设置')
      }
      const { kind, value } = change
      if (kind === 'loggingEnabled' && typeof value === 'boolean') {
        const previous = logging.settings()
        if (previous.enabled !== value) {
          updateLogging({ ...previous, enabled: value })
        }
      } else if (kind === 'closeBehavior' && isCloseBehavior(value)) {
        updateWindowPreferences({ closeBehavior: value })
      } else if (
        kind === 'rememberWindowClose' &&
        (value === 'exit' || value === 'hide')
      ) {
        updateWindowPreferences({
          closeBehavior: 'direct',
          trayEnabled: value === 'hide',
        })
      } else if (kind === 'jobRetentionDays' && isRetentionDays(value)) {
        store.setJobRetentionDays(value)
        options.onJobRetentionChanged()
      } else if (kind === 'logRetentionDays' && isRetentionDays(value)) {
        const previous = logging.settings()
        if (!previous.enabled) {
          throw new Error('请先开启日志记录')
        }
        updateLogging({ ...previous, retentionDays: value })
      } else if (kind === 'logDirectory' && typeof value === 'string') {
        const previous = logging.settings()
        if (!previous.enabled) {
          throw new Error('请先开启日志记录')
        }
        updateLogging({ ...previous, directory: value })
      } else if (kind === 'trayEnabled' && typeof value === 'boolean') {
        if (value !== tray.enabled()) {
          updateWindowPreferences({ trayEnabled: value })
        }
      } else if (kind === 'launchAtLogin' && typeof value === 'boolean') {
        login.set(value)
        if (login.current() !== value) {
          throw new Error('系统未应用开机自启设置')
        }
      } else {
        throw new Error('无效的常规设置')
      }
      return current()
    },
  }
}
