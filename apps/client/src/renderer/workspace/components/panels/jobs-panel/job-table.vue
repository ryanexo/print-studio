<script setup lang="ts">
import type { PrimaryTableCol, SortInfo } from 'tdesign-vue-next'

import { Button, Empty, Tag } from 'tdesign-vue-next'
import { computed, h, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'

import {
  canActOnJob,
  isRunning,
  jobOverviewState,
  jobStatusTheme,
} from '../../../job-console'
import { useJobActions } from './job-actions-context'
import JobActionsMenu from './job-actions-menu.vue'
import { jobTitle, label } from './job-labels'
import JobProgress from './job-progress.vue'

/** 在单元格上下文中保留完整的任务快照。 */
interface JobRow {
  id: string
  job: DesktopJob
}

/** 展示一页任务并将排序与选择交还给列表状态。 */
const props = defineProps<{
  device: (job: DesktopJob) => string
  duration: (job: DesktopJob) => string
  hasJobs: boolean
  printerLabel: (job: DesktopJob) => string
  refreshing: boolean
  rows: DesktopJob[]
  sort?: SortInfo
  status: 'loading' | 'ready' | 'unavailable'
}>()
const emit = defineEmits<{
  refresh: []
  resetFilters: []
  sortChange: [sort?: SortInfo | SortInfo[]]
}>()
const selected = defineModel<(number | string)[]>('selected', {
  required: true,
})
const { actionDisabled, actionLabel, openDetails, requestAction } =
  useJobActions()
const menu = ref<InstanceType<typeof JobActionsMenu>>()
const tableRows = computed(() =>
  props.rows.map((job) => {
    return { id: job.id, job }
  }),
)

const columns = computed<PrimaryTableCol<JobRow>[]>(() => [
  {
    checkProps: ({ row }) => {
      return { title: label('selectJob', { name: jobTitle(row.job) }) }
    },
    colKey: 'row-select',
    type: 'multiple',
    width: 38,
  },
  {
    cell: (_, { row }) => renderTask(row.job),
    colKey: 'task',
    title: label('task'),
  },
  {
    cell: (_, { row }) => renderPrinter(row.job),
    colKey: 'printer',
    title: label('printer'),
    width: 138,
  },
  {
    align: 'center',
    cell: (_, { row }) =>
      h('span', { class: 'tabular-nums' }, row.job.pages ?? '—'),
    colKey: 'pages',
    title: label('pages'),
    width: 48,
  },
  {
    align: 'center',
    cell: (_, { row }) =>
      h('span', { class: 'tabular-nums' }, row.job.copies ?? '—'),
    colKey: 'copies',
    title: label('copies'),
    width: 48,
  },
  {
    cell: (_, { row }) =>
      isRunning(row.job)
        ? h(JobProgress, { label: label('progress') })
        : h('span', { class: 'text-ink-muted' }, '—'),
    colKey: 'progress',
    title: label('progress'),
    width: 68,
  },
  {
    cell: (_, { row }) => renderDate(row.job.createdAt),
    colKey: 'created',
    sorter: true,
    title: label('created'),
    width: 144,
  },
  {
    cell: (_, { row }) => renderDate(row.job.updatedAt),
    colKey: 'updated',
    sorter: true,
    title: label('updated'),
    width: 144,
  },
  {
    cell: (_, { row }) =>
      h(
        'span',
        { class: 'whitespace-nowrap tabular-nums text-ink-dim' },
        props.duration(row.job),
      ),
    colKey: 'duration',
    title: label('duration'),
    width: 76,
  },
  {
    cell: (_, { row }) => renderState(row.job),
    colKey: 'state',
    sorter: true,
    title: label('state'),
    width: 118,
  },
  {
    cell: (_, { row }) => renderOperations(row.job),
    colKey: 'operations',
    title: label('operations'),
    width: 130,
  },
])

/** 渲染任务详情入口和任务来源或错误。 */
function renderTask(job: DesktopJob) {
  const title = jobTitle(job)
  const summary = job.error || job.source
  return [
    h(
      Button,
      {
        class: 'flex! max-w-full px-0! [&_.t-button__text]:truncate',
        'data-search-kind': 'job',
        'data-search-value': job.id,
        onClick: (event: MouseEvent) => openDetails(job, event.currentTarget),
        theme: 'primary',
        title,
        variant: 'text',
      },
      () => title,
    ),
    h(
      'small',
      {
        class: ['block truncate', job.error ? 'text-danger' : 'text-ink-muted'],
        title: summary,
      },
      summary,
    ),
  ]
}

/** 渲染系统设备名称和设备状态。 */
function renderPrinter(job: DesktopJob) {
  const device = props.device(job)
  const needsAttention = !['available', 'unverified'].includes(device)
  return [
    h(
      'span',
      { class: 'block truncate', title: job.printerName },
      props.printerLabel(job),
    ),
    h(
      'small',
      {
        class: [
          'block truncate',
          needsAttention ? 'text-danger' : 'text-ink-muted',
        ],
      },
      label(`device.${device}`),
    ),
  ]
}

/** 按系统区域格式显示任务时间。 */
function renderDate(value: number) {
  return h(
    'span',
    { class: 'whitespace-nowrap tabular-nums' },
    new Date(value).toLocaleString(),
  )
}

/** 渲染任务状态及暂停、取消中的补充状态。 */
function renderState(job: DesktopJob) {
  return [
    h(
      Tag,
      { size: 'small', theme: jobStatusTheme(job), variant: 'light' },
      () => label(`overviewStatus.${jobOverviewState(job)}`),
    ),
    job.paused &&
      h('small', { class: 'block text-ink-muted' }, label('status.paused')),
    job.cancelPending &&
      h(
        'small',
        { class: 'block text-ink-muted' },
        label('status.cancelPending'),
      ),
  ]
}

/** 渲染行内重试和共享菜单的触发按钮。 */
function renderOperations(job: DesktopJob) {
  return h('div', { class: 'flex items-center whitespace-nowrap' }, [
    canActOnJob(job, 'retry') &&
      h(
        Button,
        {
          disabled: actionDisabled.value,
          onClick: (event: MouseEvent) => {
            closeMenu()
            requestAction('retry', job, undefined, event.currentTarget)
          },
          theme: 'primary',
          variant: 'text',
        },
        () => actionLabel(job, 'retry'),
      ),
    h(
      Button,
      {
        'aria-controls': 'job-actions',
        'aria-expanded': menu.value?.contextJobId === job.id,
        'aria-label': label('operations'),
        onClick: (event: MouseEvent) => menu.value?.openContextMenu(event, job),
        shape: 'square',
        title: label('operations'),
        variant: 'text',
      },
      () => '⋯',
    ),
  ])
}

/** 根据可用性和筛选结果渲染空表及其后续操作。 */
function renderEmpty() {
  if (props.status === 'loading') {
    return null
  }
  const unavailable = props.status === 'unavailable'
  const action =
    unavailable || props.hasJobs
      ? () =>
          h(
            Button,
            {
              loading: unavailable && props.refreshing,
              onClick: () => {
                if (unavailable) {
                  emit('refresh')
                } else {
                  emit('resetFilters')
                }
              },
              variant: 'outline',
            },
            () => label(unavailable ? 'refresh' : 'resetFilters'),
          )
      : undefined

  return h(Empty, {
    ...(action ? { action } : {}),
    class:
      'w-full px-3 py-5 [&_.t-empty__action]:mt-3 [&_.t-empty__description]:mt-2 [&_.t-empty__image]:text-[56px]! [&_.t-empty__image]:text-[color:var(--td-text-color-placeholder)]! [&_.t-empty__title]:mt-2 [&_.t-empty__title]:font-semibold [&_.t-empty__title]:text-[color:var(--td-text-color-primary)]!',
    'data-job-empty': '',
    description: unavailable
      ? undefined
      : label(props.hasJobs ? 'changeFilters' : 'emptyHint'),
    title: unavailable
      ? trans('client.overview.jobsUnavailable')
      : label(props.hasJobs ? 'noMatches' : 'empty'),
    type: unavailable ? 'network-error' : 'empty',
  })
}

/** 将任务标识附到数据行，供右键事件查找。 */
function rowAttributes({ row }: { row: JobRow }) {
  return { 'data-job-id': row.id }
}

/** 只为当前页数据行打开右键菜单。 */
function handleTableContextMenu(event: MouseEvent): void {
  if (!(event.target instanceof Element)) {
    return
  }
  const row = event.target.closest<HTMLElement>('tr[data-job-id]')
  const job = props.rows.find((item) => item.id === row?.dataset.jobId)
  if (row && job) {
    menu.value?.openContextMenu(event, job, row)
  }
}

/** 关闭表格弹层，以便进入详情。 */
function closeMenu(): void {
  menu.value?.closeMenu()
}

defineExpose({ closeMenu })
</script>

<template>
  <t-alert
    v-if="status === 'unavailable' && rows.length"
    theme="warning"
    :message="label('stale')"
  />
  <div @contextmenu="handleTableContextMenu">
    <t-table
      v-model:selected-row-keys="selected"
      class="[&_.t-table__empty]:min-h-0! [&_table]:min-w-[880px] [&_td]:px-2! [&_th]:px-2!"
      :data="tableRows"
      :columns="columns"
      :sort="sort"
      :row-attributes="rowAttributes"
      :loading="status === 'loading'"
      :loading-props="{ text: trans('client.overview.jobsLoading') }"
      :empty="renderEmpty"
      row-key="id"
      max-height="clamp(176px, calc(100dvh - 355px), 560px)"
      :aria-label="label('jobs')"
      hover
      @sort-change="emit('sortChange', $event)"
    />
  </div>
  <job-actions-menu ref="menu" :rows="rows" />
</template>
