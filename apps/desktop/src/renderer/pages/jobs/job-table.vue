<script setup lang="ts">
import type { PrimaryTableCol, SortInfo } from 'tdesign-vue-next'
import type { VNode } from 'vue'

import { Button, Empty, Tag } from 'tdesign-vue-next'
import { computed, h, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { ClientEmptyValue, ClientTooltip } from '@/renderer/components'
import { commonTableConfig } from '@/renderer/components/table-config'
import { trans } from '@/renderer/locales/runtime'
import {
  canActOnJob,
  isRunning,
  jobOverviewState,
  jobStatusTheme,
} from '@/renderer/services/job-console'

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
  duration: (job: DesktopJob) => string | undefined
  hasJobs: boolean
  printerLabel: (job: DesktopJob) => string
  refreshing: boolean
  rows: DesktopJob[]
  sort?: SortInfo
  sourceLabel: (job: DesktopJob) => string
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
      return { label: label('selectJob', { name: jobTitle(row.job) }) }
    },
    className: 'job-table-selection',
    colKey: 'row-select',
    type: 'multiple',
    width: 38,
  },
  {
    cell: (_, { row }) => renderTask(row.job),
    colKey: 'task',
    minWidth: 200,
    title: label('task'),
    width: 200,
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
      row.job.pages === undefined
        ? h(ClientEmptyValue, { inline: true })
        : h('span', { class: 'tabular-nums' }, row.job.pages),
    className: 'whitespace-nowrap',
    colKey: 'pages',
    thClassName: 'whitespace-nowrap',
    title: label('pages'),
    width: 64,
  },
  {
    align: 'center',
    cell: (_, { row }) =>
      row.job.copies === undefined
        ? h(ClientEmptyValue, { inline: true })
        : h('span', { class: 'tabular-nums' }, row.job.copies),
    className: 'whitespace-nowrap',
    colKey: 'copies',
    thClassName: 'whitespace-nowrap',
    title: label('copies'),
    width: 64,
  },
  {
    cell: (_, { row }) =>
      isRunning(row.job)
        ? h(JobProgress, { label: label('progress') })
        : h(ClientEmptyValue, { inline: true }),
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
      props.duration(row.job) === undefined
        ? h(ClientEmptyValue, { inline: true })
        : h(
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
    fixed: 'right',
    title: label('operations'),
    width: 168,
  },
])
const contentWidth = computed(
  () =>
    `${columns.value.reduce((sum, column) => sum + Number(column.width), 0)}px`,
)

/** 按同一标题行高度和间距排列任务与打印机摘要。 */
function renderSummary(
  title: string,
  content: VNode,
  description: string,
  needsAttention = false,
) {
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
function renderTask(job: DesktopJob) {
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
    props.sourceLabel(job),
  )
}

/** 渲染系统设备名称和设备状态。 */
function renderPrinter(job: DesktopJob) {
  const device = props.device(job)
  const name = props.printerLabel(job)
  const needsAttention = !['available', 'unverified'].includes(device)
  return renderSummary(
    name,
    h('span', { class: 'block truncate', tabindex: 0 }, name),
    label(`device.${device}`),
    needsAttention,
  )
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
    h(Tag, { theme: jobStatusTheme(job), variant: 'light' }, () =>
      label(`overviewStatus.${jobOverviewState(job)}`),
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

/** 渲染当前任务允许的重新提交动作和共享菜单入口。 */
function renderOperations(job: DesktopJob) {
  const action = (['reprint', 'retry'] as const).find((action) =>
    canActOnJob(job, action),
  )
  const name = label('jobOperations', { name: jobTitle(job) })
  return h('div', { class: 'flex items-center whitespace-nowrap' }, [
    action &&
      h(
        Button,
        {
          disabled: actionDisabled.value,
          onClick: (event: MouseEvent) => {
            closeMenu()
            requestAction(action, job, undefined, event.currentTarget)
          },
          theme: 'primary',
          variant: 'text',
        },
        () => actionLabel(job, action),
      ),
    h(ClientTooltip, { content: label('operations') }, () =>
      h(
        Button,
        {
          'aria-controls': 'job-actions',
          'aria-expanded': menu.value?.contextJobId === job.id,
          'aria-label': name,
          onClick: (event: MouseEvent) =>
            menu.value?.openContextMenu(event, job),
          shape: 'square',
          variant: 'text',
        },
        () => '⋯',
      ),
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
      'w-full px-3 py-5 [&_.t-empty__action]:mt-3 [&_.t-empty__description]:mt-2 [&_.t-empty__image]:text-[56px]! [&_.t-empty__image]:text-client-ink-placeholder! [&_.t-empty__title]:mt-2 [&_.t-empty__title]:font-semibold [&_.t-empty__title]:text-ink!',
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
  <div class="min-w-0" @contextmenu="handleTableContextMenu">
    <t-table
      v-bind="commonTableConfig"
      v-model:selected-row-keys="selected"
      class="[&_.t-table__empty]:min-h-0!"
      :data="tableRows"
      :columns="columns"
      :table-content-width="contentWidth"
      :sort="sort"
      :row-attributes="rowAttributes"
      :loading="status === 'loading'"
      :loading-props="{ text: trans('client.overview.jobsLoading') }"
      :empty="renderEmpty"
      :aria-label="label('jobs')"
      @sort-change="emit('sortChange', $event)"
    />
  </div>
  <job-actions-menu ref="menu" :rows="rows" />
</template>

<style scoped>
:deep(.job-table-selection .t-checkbox__label) {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border-width: 0;
}

:deep(.job-table-task-title .t-button__text) {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
