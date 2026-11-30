import type { ConnectionConfig } from '../../shared/contracts'
import type {
  CloseBehavior,
  DesktopThemeMode,
  LoggingPreferences,
  PrintPreferences,
  SilentPrinterPolicy,
} from '../../shared/preferences'

/** 桌面客户端保存的通用偏好。 */
export interface StoredPreferences {
  closeBehavior?: CloseBehavior
  jobRetentionDays?: number
  logDirectories?: string[]
  logging?: LoggingPreferences
  print?: PrintPreferences
  theme?: DesktopThemeMode
  trayEnabled?: boolean
}

/** 保存的打印机设置。默认打印机字段缺失或为空时等待补录。 */
export interface StoredPrinterSettings {
  defaultPrinter?: null | string
  lastPrinter?: string
  silentPrinter?: SilentPrinterPolicy
}

/** 设置领域使用的存储接口，由运行时注入具体实现。 */
export interface SettingsRepository<T> {
  load(): T
  save(value: T): void
}

/** 桌面偏好按字段保存，未提供的字段保留原值。 */
export interface PreferenceRepository {
  load(): StoredPreferences | undefined
  save(patch: StoredPreferences): void
}

/** 客户端设置的三个存储分组。 */
export interface SettingsStore {
  close(): void
  connection: SettingsRepository<ConnectionConfig>
  preferences: PreferenceRepository
  printers: SettingsRepository<StoredPrinterSettings>
}
