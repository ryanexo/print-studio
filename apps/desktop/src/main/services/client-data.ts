import { DAY_MS, RESET_CONFIRMATION } from '../../shared/preferences'

const historyRanges = new Map<unknown, number>([
  ['all', Infinity],
  ['day', DAY_MS],
  ['hour', 3_600_000],
  ['month', 30 * DAY_MS],
  ['week', 7 * DAY_MS],
])

/** 管理任务历史清理及请求重置前的业务校验。 */
export function createClientDataActions(options: {
  clearHistory(from: number, to: number): number
  hasUnfinishedJobs(): boolean
  reset(restart: boolean): void
}) {
  return {
    /** 清理所选时段内结束的任务，返回删除的任务数。 */
    clearHistory(value: unknown): number {
      const duration = historyRanges.get(value)
      if (duration === undefined) {
        throw new Error('无效的清理时间范围')
      }
      const now = Date.now()
      return options.clearHistory(
        now - duration,
        duration === Infinity ? Infinity : now,
      )
    },
    /** 要求完整确认文案，并拒绝有未结束任务时的重置。 */
    reset(value: unknown): 'busy' | 'started' {
      if (
        typeof value !== 'object' ||
        value === null ||
        !('confirmation' in value) ||
        value.confirmation !== RESET_CONFIRMATION ||
        !('restart' in value) ||
        typeof value.restart !== 'boolean'
      ) {
        throw new Error('无效的重置确认')
      }
      if (options.hasUnfinishedJobs()) {
        return 'busy'
      }
      options.reset(value.restart)
      return 'started'
    },
  }
}
