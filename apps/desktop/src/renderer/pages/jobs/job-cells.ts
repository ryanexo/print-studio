import type { VNode } from 'vue'

import { Button, Empty, Tag } from 'tdesign-vue-next'
import { h } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { ClientEmptyValue, ClientTooltip } from '@/renderer/components'
import { trans } from '@/renderer/locales/runtime'
import {
  isRunning,
  jobOverviewState,
  jobStatusTheme,
} from '@/renderer/services/job-console'

import { jobTitle, label } from './job-labels'
import JobProgress from './job-progress.vue'

/** 在单元格上下文中保留完整的任务快照。 */
export interface JobRow {
  id: string
  job: DesktopJob
}

/** 按同一标题行高度和间距排列任务与打印机摘要。 */
export function renderSummary(
  title: string,
  content: VNode,
  description: string,
  needsAttention = false,
): VNode {
  return h('div', { class: 'grid min-w-0 gap-1' }, [
    h('div', { class: 'grid min-h-client-control-m min-w-0 items-center' }, [
      h(ClientTooltip, { content: title }, () => content),
    ]),
    h(
      'span',
      {
        class: [
          'block truncate',
          needsAttention ? 'text-danger' : 'text-ink-muted',
        ],
      },
      description,
    ),
  ])
}

/** 渲染任务详情入口和可读的提交来源。 */
export function renderTaskCell(
  job: DesktopJob,
  sourceLabel: (job: DesktopJob) => string,
  openDetails: (job: DesktopJob, trigger?: EventTarget | null) => void,
): VNode {
  const title = jobTitle(job)
  return renderSummary(
    title,
    h(
      Button,
      {
        class: 'job-table-task-title max-w-full px-0!',
        'data-search-kind': 'job',
        'data-search-value': job.id,
        onClick: (event: MouseEvent) => openDetails(job, event.currentTarget),
        theme: 'primary',
        variant: 'text',
      },
      () => title,
    ),
    sourceLabel(job),
  )
}

/** 渲染系统设备名称和设备状态。 */
export function renderPrinterCell(
  job: DesktopJob,
  printerLabel: (job: DesktopJob) => string,
  device: (job: DesktopJob) => string,
): VNode {
  const state = device(job)
  const name = printerLabel(job)
  const needsAttention = !['available', 'unverified'].includes(state)
  return renderSummary(
    name,
    h('span', { class: 'block truncate', tabindex: 0 }, name),
    label(`device.${state}`),
    needsAttention,
  )
}

/** 渲染任务状态及暂停、取消中的补充状态。 */
export function renderStateCell(job: DesktopJob): VNode[] {
  const nodes: VNode[] = [
    h(Tag, { theme: jobStatusTheme(job), variant: 'light' }, () =>
      label(`overviewStatus.${jobOverviewState(job)}`),
    ),
  ]
  if (job.paused) {
    nodes.push(
      h('small', { class: 'block text-ink-muted' }, label('status.paused')),
    )
  }
  if (job.cancelPending) {
    nodes.push(
      h(
        'small',
        { class: 'block text-ink-muted' },
        label('status.cancelPending'),
      ),
    )
  }
  return nodes
}

/** 按系统区域格式显示任务时间。 */
export function renderDateCell(value: number): VNode {
  return h(
    'span',
    { class: 'whitespace-nowrap tabular-nums' },
    new Date(value).toLocaleString(),
  )
}

/** 渲染整数数量，缺失时显示占位符。 */
export function renderCountCell(value: number | undefined): VNode {
  return value === undefined
    ? h(ClientEmptyValue, { inline: true })
    : h('span', { class: 'tabular-nums' }, value)
}

/** 渲染执行中的不确定进度条或占位符。 */
export function renderProgressCell(job: DesktopJob): VNode {
  return isRunning(job)
    ? h(JobProgress, { label: label('progress') })
    : h(ClientEmptyValue, { inline: true })
}

/** 从首次渲染开始计时；排队任务从提交开始计算等待时长。 */
export function waitingOrExecutionSeconds(
  job: DesktopJob,
  now: number,
): number | undefined {
  const started = job.status === 'queued' ? job.createdAt : job.startedAt
  if (started === undefined) {
    return undefined
  }
  const end = isRunning(job) ? now : job.updatedAt
  return Math.max(0, Math.floor((end - started) / 1000))
}

/** 根据可用性和筛选结果渲染空表及其后续操作。 */
export function renderJobEmpty(options: {
  emptyHintKey: string
  emptyTitleKey: string
  hasFilters: boolean
  hasJobs: boolean
  onRefresh: () => void
  onResetFilters: () => void
  refreshing: boolean
  status: 'loading' | 'ready' | 'unavailable'
}): VNode {
  if (options.status === 'loading') {
    return h('span')
  }
  const unavailable = options.status === 'unavailable'
  const filtered = options.hasFilters && options.hasJobs
  const action =
    unavailable || filtered
      ? () =>
          h(
            Button,
            {
              loading: unavailable && options.refreshing,
              onClick: () => {
                if (unavailable) {
                  options.onRefresh()
                } else {
                  options.onResetFilters()
                }
              },
              variant: 'outline',
            },
            () => label(unavailable ? 'refresh' : 'resetFilters'),
          )
      : undefined
  return h(Empty, {
    action,
    class:
      'w-full px-3 py-5 [&_.t-empty__action]:mt-3 [&_.t-empty__description]:mt-2 [&_.t-empty__image]:text-[56px]! [&_.t-empty__image]:text-ink-placeholder! [&_.t-empty__title]:mt-2 [&_.t-empty__title]:font-semibold [&_.t-empty__title]:text-ink!',
    'data-job-empty': '',
    description: unavailable
      ? undefined
      : label(filtered ? 'changeFilters' : options.emptyHintKey),
    title: unavailable
      ? trans('client.overview.jobsUnavailable')
      : label(filtered ? 'noMatches' : options.emptyTitleKey),
    type: unavailable ? 'network-error' : 'empty',
  })
}
