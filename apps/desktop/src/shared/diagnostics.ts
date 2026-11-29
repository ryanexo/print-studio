/** 单日诊断快照及当前目录中可查看的本地日期。 */
export interface DailyLogSnapshot {
  date: null | string
  dates: string[]
  entries: string[]
}

/** 使用系统本地日历生成日志日期键。 */
export function localLogDate(value: Date): string {
  return [
    String(value.getFullYear()).padStart(4, '0'),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0'),
  ].join('-')
}

/** 校验 IPC 和文件名中的公历日期，拒绝路径及溢出的日期。 */
export function isLogDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const parsed = new Date(`${value}T00:00:00Z`)
  return (
    Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(value)
  )
}
