<script setup lang="ts">
import type { PrimaryTableCol } from 'tdesign-vue-next'
import type { VNode } from 'vue'

import { Button } from 'tdesign-vue-next'
import { computed, h, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { ClientTooltip } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { commonTableConfig } from '@/renderer/components/table-config'
import { trans } from '@/renderer/locales/runtime'
import {
  canActOnJob,
  canEditJob,
  canPreviewJob,
} from '@/renderer/services/job-console'

import type { JobRow } from './job-cells'

import { useJobActions } from './job-actions-context'
import JobActionsMenu from './job-actions-menu.vue'
import {
  renderCountCell,
  renderDateCell,
  renderJobEmpty,
  renderPrinterCell,
  renderProgressCell,
  renderStateCell,
  renderTaskCell,
} from './job-cells'
import { jobTitle, label } from './job-labels'

/** 按队列顺序展示进行中任务，并提供行内排序与状态操作。 */
const props = defineProps<{
  device: (job: DesktopJob) => string
  duration: (job: DesktopJob) => string | undefined
  hasFilters: boolean
  hasJobs: boolean
  maxPosition: number
  printerLabel: (job: DesktopJob) => string
  refreshing: boolean
  rows: DesktopJob[]
  sourceLabel: (job: DesktopJob) => string
  status: 'loading' | 'ready' | 'unavailable'
}>()
const emit = defineEmits<{
  refresh: []
  resetFilters: []
}>()
const selected = defineModel<(number | string)[]>('selected', {
  required: true,
})
const {
  actionDisabled,
  actionLabel,
  openDetails,
  requestAction,
  requestEdit,
  requestPreview,
  requestReorder,
} = useJobActions()
const menu = ref<InstanceType<typeof JobActionsMenu>>()
const tableRows = computed(() =>
  props.rows.map((job) => {
    return { id: job.id, job }
  }),
)

/** 队列顺序列：位置号，悬停显示上移和下移微交互。 */
function renderPositionCell({ row }: { row: JobRow }): VNode {
  const job = row.job
  const move = (target: 'down' | 'up') => {
    if (actionDisabled.value) {
      return
    }
    closeMenu()
    requestReorder(job, target)
  }
  const buttons = [
    {
      disabled: actionDisabled.value || !canMoveUp(job),
      key: 'up',
      label: label('moveUp'),
      name: 'chevron-up' as const,
      onClick: () => move('up'),
    },
    {
      disabled: actionDisabled.value || !canMoveDown(job),
      key: 'down',
      label: label('moveDown'),
      name: 'chevron-down' as const,
      onClick: () => move('down'),
    },
  ]
  return h('div', { class: 'job-queue-order flex items-center gap-1' }, [
    h(
      'span',
      { class: 'w-6 text-center text-ink-dim tabular-nums' },
      job.queuePosition,
    ),
    h(
      'span',
      { class: 'job-queue-order__controls flex flex-col' },
      buttons.map((item) =>
        h(
          Button,
          {
            'aria-label': item.label,
            disabled: item.disabled,
            onClick: item.onClick,
            shape: 'square',
            size: 'small',
            variant: 'text',
          },
          () => h(ClientIcon, { class: 'size-3.5', name: item.name }),
        ),
      ),
    ),
  ])
}

/** 队列首位不能上移，末位不能下移。 */
function canMoveUp(job: DesktopJob): boolean {
  return job.status === 'queued' && (job.queuePosition ?? 1) > 1
}
function canMoveDown(job: DesktopJob): boolean {
  return (
    job.status === 'queued' &&
    (job.queuePosition ?? props.maxPosition) < props.maxPosition
  )
}

/** 渲染当前任务允许的行内操作和共享菜单入口。 */
function renderOperations(job: DesktopJob) {
  const stateAction = (['pause', 'resume', 'cancel'] as const).find((action) =>
    canActOnJob(job, action),
  )
  const menuName = label('jobOperations', { name: jobTitle(job) })
  const buttons = [
    stateAction && {
      disabled: actionDisabled.value,
      key: stateAction,
      node: h(
        Button,
        {
          disabled: actionDisabled.value,
          onClick: (event: MouseEvent) => {
            closeMenu()
            requestAction(stateAction, job, undefined, event.currentTarget)
          },
          theme: stateAction === 'cancel' ? 'danger' : 'primary',
          variant: 'text',
        },
        () => actionLabel(job, stateAction),
      ),
    },
    canEditJob(job) && {
      disabled: actionDisabled.value,
      key: 'edit',
      node: h(
        Button,
        {
          disabled: actionDisabled.value,
          onClick: (event: MouseEvent) => {
            closeMenu()
            requestEdit(job, event.currentTarget)
          },
          variant: 'text',
        },
        () => label('actions.edit'),
      ),
    },
    canPreviewJob(job) && {
      disabled: false,
      key: 'preview',
      node: h(
        Button,
        {
          onClick: (event: MouseEvent) => {
            closeMenu()
            requestPreview(job, event.currentTarget)
          },
          variant: 'text',
        },
        () => label('actions.preview'),
      ),
    },
  ].filter(Boolean) as {
    disabled: boolean
    key: string
    node: ReturnType<typeof h>
  }[]
  return h('div', { class: 'flex items-center whitespace-nowrap' }, [
    ...buttons.map((item) => item.node),
    h(ClientTooltip, { content: label('operations') }, () =>
      h(
        Button,
        {
          'aria-controls': 'job-actions',
          'aria-expanded': menu.value?.contextJobId === job.id,
          'aria-label': menuName,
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
    cell: (_, { row }) => renderPositionCell({ row }),
    colKey: 'order',
    thClassName: 'whitespace-nowrap',
    title: label('order'),
    width: 104,
  },
  {
    cell: (_, { row }) => renderTask(row),
    colKey: 'task',
    minWidth: 200,
    title: label('task'),
    width: 220,
  },
  {
    cell: (_, { row }) => renderState(row),
    colKey: 'state',
    title: label('state'),
    width: 118,
  },
  {
    cell: (_, { row }) => renderPrinter(row),
    colKey: 'printer',
    title: label('printer'),
    width: 138,
  },
  {
    align: 'center',
    cell: (_, { row }) => renderProgress(row),
    colKey: 'progress',
    title: label('progress'),
    width: 68,
  },
  {
    align: 'center',
    cell: (_, { row }) => renderPages(row),
    className: 'whitespace-nowrap',
    colKey: 'pages',
    thClassName: 'whitespace-nowrap',
    title: label('pages'),
    width: 64,
  },
  {
    align: 'center',
    cell: (_, { row }) => renderCopies(row),
    className: 'whitespace-nowrap',
    colKey: 'copies',
    thClassName: 'whitespace-nowrap',
    title: label('copies'),
    width: 64,
  },
  {
    cell: (_, { row }) => renderCreated(row),
    colKey: 'created',
    title: label('created'),
    width: 144,
  },
  {
    cell: (_, { row }) => renderDuration(row),
    colKey: 'duration',
    title: label('duration'),
    width: 118,
  },
  {
    cell: (_, { row }) => renderOperations(row.job),
    colKey: 'operations',
    fixed: 'right',
    title: label('operations'),
    width: 210,
  },
])
const contentWidth = computed(
  () =>
    `${columns.value.reduce((sum, column) => sum + Number(column.width), 0)}px`,
)

/** 将渲染函数绑定到行上下文。 */
function renderTask({ job }: JobRow) {
  return renderTaskCell(job, props.sourceLabel, openDetails)
}
function renderState({ job }: JobRow) {
  return renderStateCell(job)
}
function renderPrinter({ job }: JobRow) {
  return renderPrinterCell(job, props.printerLabel, props.device)
}
function renderProgress({ job }: JobRow) {
  return renderProgressCell(job)
}
function renderPages({ job }: JobRow) {
  return renderCountCell(job.pages)
}
function renderCopies({ job }: JobRow) {
  return renderCountCell(job.copies)
}
function renderCreated({ job }: JobRow) {
  return renderDateCell(job.createdAt)
}
function renderDuration({ job }: JobRow) {
  return props.duration(job)
}

/** 根据可用性和筛选结果渲染空表及其后续操作。 */
function renderEmpty() {
  return renderJobEmpty({
    emptyHintKey: 'queueEmptyHint',
    emptyTitleKey: 'queueEmpty',
    hasFilters: props.hasFilters,
    hasJobs: props.hasJobs,
    onRefresh: () => emit('refresh'),
    onResetFilters: () => emit('resetFilters'),
    refreshing: props.refreshing,
    status: props.status,
  })
}

/** 将任务标识附到数据行，供右键事件查找。 */
function rowAttributes({ row }: { row: JobRow }) {
  return { 'data-job-id': row.id }
}

/** 只为当前数据行打开右键菜单。 */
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
      :row-attributes="rowAttributes"
      :loading="status === 'loading'"
      :loading-props="{ text: trans('client.overview.jobsLoading') }"
      :empty="renderEmpty"
      :aria-label="label('queue')"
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

/* 排序按钮仅在行悬停或键盘聚焦时浮现，保持队列号可读。 */
.job-queue-order__controls {
  opacity: 0;
  transition: opacity 120ms ease;
}
.job-queue-order:hover .job-queue-order__controls,
.job-queue-order:focus-within .job-queue-order__controls {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  .job-queue-order__controls {
    transition: none;
  }
}
</style>
