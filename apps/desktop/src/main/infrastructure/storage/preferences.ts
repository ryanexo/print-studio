import type { StoredPreferences } from '../../core/settings'

import {
  DEFAULT_LOG_RETENTION_DAYS,
  DEFAULT_PRINT_PREFERENCES,
  isCloseBehavior,
  isDesktopThemeMode,
  isLoggingPreferences,
  isPrintPreferences,
  isRetentionDays,
} from '../../../shared/preferences'

/** 校验数据库或旧设置文件中的通用偏好。 */
export function parseStoredPreferences(value: unknown): StoredPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid desktop preferences')
  }
  const record = value as Record<string, unknown>
  const stored: StoredPreferences = {}
  if (record.closeBehavior !== undefined) {
    if (!isCloseBehavior(record.closeBehavior)) {
      throw new Error('Invalid desktop preferences')
    }
    stored.closeBehavior = record.closeBehavior
  }
  if (record.jobRetentionDays !== undefined) {
    if (!isRetentionDays(record.jobRetentionDays)) {
      throw new Error('Invalid desktop preferences')
    }
    stored.jobRetentionDays = record.jobRetentionDays
  }
  if (record.logDirectories !== undefined) {
    if (
      !Array.isArray(record.logDirectories) ||
      !record.logDirectories.every((directory) => typeof directory === 'string')
    ) {
      throw new Error('Invalid desktop preferences')
    }
    stored.logDirectories = record.logDirectories
  }
  if (record.theme !== undefined) {
    if (!isDesktopThemeMode(record.theme)) {
      throw new Error('Invalid desktop preferences')
    }
    stored.theme = record.theme
  }
  if (record.print !== undefined) {
    const print =
      typeof record.print === 'object' &&
      record.print &&
      !Array.isArray(record.print)
        ? { maxPages: DEFAULT_PRINT_PREFERENCES.maxPages, ...record.print }
        : record.print
    if (!isPrintPreferences(print)) {
      throw new Error('Invalid desktop preferences')
    }
    stored.print = print
  }
  if (record.logging !== undefined) {
    const logging =
      typeof record.logging === 'object' && record.logging
        ? { retentionDays: DEFAULT_LOG_RETENTION_DAYS, ...record.logging }
        : record.logging
    if (!isLoggingPreferences(logging)) {
      throw new Error('Invalid desktop preferences')
    }
    stored.logging = logging
  }
  if (record.trayEnabled !== undefined) {
    if (typeof record.trayEnabled !== 'boolean') {
      throw new Error('Invalid desktop preferences')
    }
    stored.trayEnabled = record.trayEnabled
  }
  return stored
}
