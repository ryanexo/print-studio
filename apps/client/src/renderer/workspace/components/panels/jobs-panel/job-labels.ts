import type { DesktopJob } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'

/** 读取任务页文案。 */
export function label(key: string, values?: Record<string, string>): string {
  return trans(`client.jobs.${key}`, values)
}
/** 显示用户可理解的任务名称。 */
export function jobTitle(job: DesktopJob): string {
  return job.name || label('unnamed', { id: job.id.slice(-8) })
}
