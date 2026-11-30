import type { DesktopJob, ServerInfo } from '../../../shared/contracts'

import { trans } from '../../locales/runtime'

/** 读取任务页文案。 */
export function label(key: string, values?: Record<string, string>): string {
  return trans(`client.jobs.${key}`, values)
}
/** 显示用户可理解的任务名称。 */
export function jobTitle(job: DesktopJob): string {
  return job.name || label('unnamed', { id: job.id.slice(-8) })
}

/** 将队列的归属标识转换为用户可理解的提交来源。 */
export function jobSourceLabel(
  source: DesktopJob['source'],
  trusts?: ServerInfo['trusts'],
): string {
  if (source === 'desktop') {
    return label('sources.desktop')
  }
  if (!source?.startsWith('web:')) {
    return label('sources.unknown')
  }
  const trust = trusts?.find(({ id }) => source === `web:${id}`)
  return trust
    ? label('sources.webOrigin', { origin: trust.origin })
    : label('sources.web')
}
