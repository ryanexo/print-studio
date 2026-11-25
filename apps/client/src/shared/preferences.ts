/** 桌面客户端保存的主题模式。 */
export type DesktopThemeMode = 'dark' | 'light' | 'system'

/** 判断外部值是否为受支持的主题模式。 */
export function isDesktopThemeMode(value: unknown): value is DesktopThemeMode {
  return value === 'dark' || value === 'light' || value === 'system'
}
