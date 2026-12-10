import { DEFAULT_PRINT_LIMITS } from '@printstack/bridge'

/** 桌面客户端保存的主题模式。 */
export type DesktopThemeMode = 'dark' | 'light' | 'system'

export const DEFAULT_DESKTOP_THEME_MODE = 'system' satisfies DesktopThemeMode

/** 判断外部值是否为受支持的主题模式。 */
export function isDesktopThemeMode(value: unknown): value is DesktopThemeMode {
  return value === 'dark' || value === 'light' || value === 'system'
}

/** 工作区显示的常规偏好；不支持的系统自启能力返回 null。 */
export interface GeneralPreferences {
  closeBehavior: CloseBehavior
  jobRetentionDays: number
  launchAtLogin: boolean | null
  logging: LoggingPreferences
  /** 诊断日志写入是否处于失败状态；失败期间条目不会落盘。 */
  loggingWriteFailed: boolean
  trayEnabled: boolean
}

/** 工作区关闭时直接处理或询问。 */
export type CloseBehavior = 'ask' | 'direct'

/** 工作区手动清理任务历史支持的时间范围。 */
export const JOB_HISTORY_RANGES = [
  'hour',
  'day',
  'week',
  'month',
  'all',
] as const
/** 用户选择的手动清理时段。 */
export type JobHistoryRange = (typeof JOB_HISTORY_RANGES)[number]

/** 验证弹层返回的清理范围。 */
export function isJobHistoryRange(value: string): value is JobHistoryRange {
  return JOB_HISTORY_RANGES.some((range) => range === value)
}

/** 重置所有数据时必须逐字输入的确认文案。 */
export const RESET_CONFIRMATION = '重置所有数据'

/** 工作区提交的重置确认与重新启动选项。 */
export interface ResetDataRequest {
  confirmation: string
  restart: boolean
}

/** 一天的毫秒数，用于任务结束时间的滚动保留窗口。 */
export const DAY_MS = 86_400_000

/** 校验工作区关闭行为。 */
export function isCloseBehavior(value: unknown): value is CloseBehavior {
  return value === 'direct' || value === 'ask'
}

/** 默认保留最近 30 天已结束的任务。 */
export const DEFAULT_JOB_RETENTION_DAYS = 30

/** 默认保留最近七个本地日历日。 */
export const DEFAULT_LOG_RETENTION_DAYS = 7
/** 客户端允许配置的最长日志保留天数。 */
export const MAX_RETENTION_DAYS = 3650

/** 判断自定义保留天数是否在支持范围内。 */
export function isRetentionDays(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_RETENTION_DAYS
  )
}

/** 诊断日志的记录开关、保存目录及保留天数。 */
export interface LoggingPreferences {
  directory: string
  enabled: boolean
  retentionDays: number
}

/** 关闭确认中可记住的操作。 */
export type WindowCloseChoice = 'exit' | 'hide'

/** 常规偏好支持的设置操作。 */
export type GeneralPreferenceChange =
  | { kind: 'closeBehavior'; value: CloseBehavior }
  | { kind: 'jobRetentionDays' | 'logRetentionDays'; value: number }
  | { kind: 'launchAtLogin' | 'loggingEnabled' | 'trayEnabled'; value: boolean }
  | { kind: 'logDirectory'; value: string }
  | { kind: 'rememberWindowClose'; value: WindowCloseChoice }

/** 校验跨进程和持久化的日志配置结构。 */
export function isLoggingPreferences(
  value: unknown,
): value is LoggingPreferences {
  return (
    typeof value === 'object' &&
    value !== null &&
    'directory' in value &&
    typeof value.directory === 'string' &&
    'enabled' in value &&
    typeof value.enabled === 'boolean' &&
    'retentionDays' in value &&
    isRetentionDays(value.retentionDays)
  )
}

/** 渲染警告的处理策略；`block` 阻止打印，`allow` 记录警告后继续提交。 */
export type PrintWarningPolicy = 'allow' | 'block'

/** 判断外部值是否为受支持的警告处理策略。 */
export function isPrintWarningPolicy(
  value: unknown,
): value is PrintWarningPolicy {
  return value === 'allow' || value === 'block'
}

/** 桌面客户端保存的打印执行偏好。 */
export interface PrintPreferences {
  /** 单个任务在应用页码筛选前允许的最大页数。 */
  maxPages: number
  /** 渲染打印内容的最长时间（毫秒），含渲染窗口加载。 */
  renderTimeoutMs: number
  /** 提交系统打印队列的最长时间（毫秒）。 */
  submitTimeoutMs: number
  /** 渲染警告处理策略。 */
  warningPolicy: PrintWarningPolicy
}

/** 打印执行偏好的默认值。 */
export const DEFAULT_PRINT_PREFERENCES: Readonly<PrintPreferences> =
  Object.freeze({
    maxPages: DEFAULT_PRINT_LIMITS.maxPages,
    renderTimeoutMs: 60_000,
    submitTimeoutMs: 30_000,
    warningPolicy: 'allow',
  })

/** 判断输入是否为有效的毫秒超时。 */
export function isMilliseconds(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 2_147_483_647
  )
}

/** 判断外部值是否为有效的单任务页数上限。 */
export function isPrintPageCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

/** 判断外部值是否为完整的打印执行偏好。 */
export function isPrintPreferences(value: unknown): value is PrintPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const preferences = value as Record<string, unknown>
  return (
    isPrintPageCount(preferences.maxPages) &&
    isMilliseconds(preferences.renderTimeoutMs) &&
    isMilliseconds(preferences.submitTimeoutMs) &&
    isPrintWarningPolicy(preferences.warningPolicy)
  )
}

/** 静默打印请求未指定打印机时使用的设备策略。 */
export type SilentPrinterPolicy =
  { mode: 'default' | 'last' } | { mode: 'specified'; printerName: string }

/** 工作区使用的已生效打印机设置。 */
export interface PrinterSettings {
  defaultPrinter: null | string
  silentPrinter: SilentPrinterPolicy
}

/** 工作区一次只提交一个打印机设置变更。 */
export type PrinterSettingsChange =
  | { kind: 'defaultPrinter'; value: string }
  | { kind: 'silentPrinter'; value: SilentPrinterPolicy }

/** 校验可用于系统打印队列的标识。 */
export function isPrinterName(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 512
}

/** 校验静默打印设备策略。 */
export function isSilentPrinterPolicy(
  value: unknown,
): value is SilentPrinterPolicy {
  if (typeof value !== 'object' || value === null || !('mode' in value)) {
    return false
  }
  return (
    value.mode === 'default' ||
    value.mode === 'last' ||
    (value.mode === 'specified' &&
      'printerName' in value &&
      isPrinterName(value.printerName))
  )
}
