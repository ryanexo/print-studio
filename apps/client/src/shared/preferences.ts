/** 桌面客户端保存的主题模式。 */
export type DesktopThemeMode = 'dark' | 'light' | 'system'

/** 判断外部值是否为受支持的主题模式。 */
export function isDesktopThemeMode(value: unknown): value is DesktopThemeMode {
  return value === 'dark' || value === 'light' || value === 'system'
}

/** 工作区显示的常规偏好；不支持的系统自启能力返回 null。 */
export interface GeneralPreferences {
  launchAtLogin: boolean | null
  logging: LoggingPreferences
  trayEnabled: boolean
}

/** 诊断日志的记录开关和保存目录。 */
export interface LoggingPreferences {
  directory: string
  enabled: boolean
}

/** 常规偏好每次只提交一个独立变更。 */
export type GeneralPreferenceChange =
  | { kind: 'launchAtLogin' | 'loggingEnabled' | 'trayEnabled'; value: boolean }
  | { kind: 'logDirectory'; value: string }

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
    typeof value.enabled === 'boolean'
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
    renderTimeoutMs: 60_000,
    submitTimeoutMs: 30_000,
    warningPolicy: 'block',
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

/** 判断外部值是否为完整的打印执行偏好。 */
export function isPrintPreferences(value: unknown): value is PrintPreferences {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const preferences = value as Record<string, unknown>
  return (
    isMilliseconds(preferences.renderTimeoutMs) &&
    isMilliseconds(preferences.submitTimeoutMs) &&
    isPrintWarningPolicy(preferences.warningPolicy)
  )
}
