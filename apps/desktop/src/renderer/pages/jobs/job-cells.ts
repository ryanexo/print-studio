import type { VNode } from 'vue'

import { Button, Tag } from 'tdesign-vue-next'
import { h } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import {
  ClientEmptyValue,
  ClientTableEmpty,
  ClientTooltip,
} from '@/renderer/components'
import { trans } from '@/renderer/locales/runtime'
import {
  executionSeconds,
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
  compact = false,
): VNode {
  return h(
    'div',
    { class: compact ? 'grid min-w-0 gap-0.5' : 'grid min-w-0 gap-1' },
    [
      h(
        'div',
        {
          class: [
            'grid min-w-0 items-center',
            !compact && 'min-h-client-control-m',
          ],
        },
        [h(ClientTooltip, { content: title }, () => content)],
      ),
      h(
        'span',
        {
          class: [
            'block truncate',
            compact && 'text-client-body-sm',
            needsAttention ? 'text-danger' : 'text-ink-muted',
          ],
        },
        description,
      ),
    ],
  )
}

/** 渲染任务详情入口和可读的提交来源。 */
export function renderTaskCell(
  job: DesktopJob,
  sourceLabel: (job: DesktopJob) => string,
  openDetails: (job: DesktopJob, trigger?: EventTarget | null) => void,
  density?: 'compact',
): VNode {
  const title = jobTitle(job)
  return renderSummary(
    title,
    h(
      Button,
      {
        class: [
          'job-table-task-title max-w-full px-0!',
          density === 'compact' && 'h-auto! justify-start! font-medium',
        ],
        'data-search-kind': 'job',
        'data-search-value': job.id,
        onClick: (event: MouseEvent) => openDetails(job, event.currentTarget),
        theme: 'primary',
        variant: 'text',
      },
      () => title,
    ),
    sourceLabel(job),
    false,
    density === 'compact',
  )
}

/** 渲染系统设备名称和设备状态。 */
export function renderPrinterCell(
  job: DesktopJob,
  printerLabel: (job: DesktopJob) => string,
  device: (job: DesktopJob) => string,
  display?: 'anomalies',
): VNode {
  const state = device(job)
  const name = printerLabel(job)
  const needsAttention = !['available', 'unverified'].includes(state)
  const content = h('span', { class: 'block truncate', tabindex: 0 }, name)
  if (display === 'anomalies' && !needsAttention) {
    return h(ClientTooltip, { content: name }, () => content)
  }
  return renderSummary(
    name,
    content,
    label(
      display === 'anomalies' && state === 'missing'
        ? 'historyPrinterMissing'
        : `device.${state}`,
    ),
    needsAttention,
    display === 'anomalies',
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
  if (job.status !== 'queued') {
    return executionSeconds(job, now)
  }
  return Math.max(0, Math.floor((now - job.createdAt) / 1000))
}

/** 任务表格在数据可用时的空状态文案及操作。 */
export interface JobEmptyContent {
  action?: { labelKey: string; onClick: () => void }
  titleKey: string
}

/** 渲染任务表格的空状态及其恢复操作。 */
export function renderJobEmpty(options: {
  content: JobEmptyContent
  retry?: { onClick: () => void; refreshing: boolean }
  status: 'loading' | 'ready' | 'unavailable'
}): VNode {
  if (options.status === 'loading') {
    return h('span')
  }
  const unavailable = options.status === 'unavailable'
  const retry = options.retry && { ...options.retry, labelKey: 'refresh' }
  const action = unavailable ? retry : options.content.action

  return h(
    ClientTableEmpty,
    {
      'data-job-empty': '',
      title: unavailable
        ? trans('client.overview.jobsUnavailable')
        : label(options.content.titleKey),
      type: unavailable ? 'network-error' : 'empty',
    },
    action
      ? {
          action: () =>
            h(
              Button,
              {
                loading: unavailable && options.retry?.refreshing,
                onClick: action.onClick,
                variant: 'outline',
              },
              () => label(action.labelKey),
            ),
        }
      : undefined,
  )
}
