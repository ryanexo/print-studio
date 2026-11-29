<script setup lang="ts">
import type { PrimaryTableCol, SortInfo } from 'tdesign-vue-next'

import { Button } from 'tdesign-vue-next'
import { computed, h, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { ClientTooltip } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { commonTableConfig } from '@/renderer/components/table-config'
import { trans } from '@/renderer/locales/runtime'
import { canActOnJob } from '@/renderer/services/job-console'

import type { JobRow } from './job-cells'

import { useJobActions } from './job-actions-context'
import JobActionsMenu from './job-actions-menu.vue'
import {
  renderCountCell,
  renderDateCell,
  renderJobEmpty,
  renderPrinterCell,
  renderStateCell,
  renderTaskCell,
} from './job-cells'
import { jobTitle, label } from './job-labels'

/** 展示一页历史任务，提供排序、选择和重新提交入口。 */
const props = defineProps<{
  device: (job: DesktopJob) => string
  duration: (job: DesktopJob) => string | undefined
  hasFilters: boolean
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
const { actionDisabled, openDetails, requestAction } = useJobActions()
const menu = ref<InstanceType<typeof JobActionsMenu>>()
const tableRows = computed(() =>
  props.rows.map((job) => {
    return { id: job.id, job }
  }),
)

/** 渲染当前任务允许的重新提交动作和共享菜单入口。 */
function renderOperations(job: DesktopJob) {
  const action = (['reprint', 'retry'] as const).find((item) =>
    canActOnJob(job, item),
  )
  const menuName = label('jobOperations', { name: jobTitle(job) })
  return h(
    'div',
    { class: 'flex items-center justify-end gap-1 whitespace-nowrap' },
    [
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
          {
            default: () => label(`historyActions.${action}`),
            icon: () =>
              h(ClientIcon, {
                class: 'size-4',
                name: action === 'reprint' ? 'print' : 'refresh',
              }),
          },
        ),
      h(ClientTooltip, { content: label('historyActions.more') }, () =>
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
          { icon: () => h(ClientIcon, { class: 'size-4', name: 'more' }) },
        ),
      ),
    ],
  )
}

const columns = computed<PrimaryTableCol<JobRow>[]>(() => [
  {
    checkProps: ({ row }) => {
      return { label: label('selectJob', { name: jobTitle(row.job) }) }
    },
    className: 'job-table-selection',
    colKey: 'row-select',
    minWidth: 40,
    type: 'multiple',
    width: 40,
  },
  {
    cell: (_, { row }) => renderTask(row),
    colKey: 'task',
    minWidth: 200,
    title: label('task'),
  },
  {
    cell: (_, { row }) => renderState(row),
    colKey: 'state',
    minWidth: 106,
    sorter: true,
    title: label('state'),
    width: 106,
  },
  {
    cell: (_, { row }) => renderPrinter(row),
    colKey: 'printer',
    minWidth: 148,
    title: label('printer'),
    width: 148,
  },
  {
    align: 'center',
    cell: (_, { row }) => renderPages(row),
    className: 'whitespace-nowrap',
    colKey: 'pages',
    minWidth: 56,
    thClassName: 'whitespace-nowrap',
    title: label('pages'),
    width: 56,
  },
  {
    align: 'center',
    cell: (_, { row }) => renderCopies(row),
    className: 'whitespace-nowrap',
    colKey: 'copies',
    minWidth: 56,
    thClassName: 'whitespace-nowrap',
    title: label('copies'),
    width: 56,
  },
  {
    cell: (_, { row }) => renderCreated(row),
    colKey: 'created',
    minWidth: 164,
    sorter: true,
    title: label('created'),
    width: 164,
  },
  {
    cell: (_, { row }) => renderDuration(row),
    colKey: 'duration',
    minWidth: 88,
    title: label('duration'),
    width: 88,
  },
  {
    cell: (_, { row }) => renderOperations(row.job),
    colKey: 'operations',
    fixed: 'right',
    minWidth: 136,
    title: label('operations'),
    width: 136,
  },
])
const contentWidth = computed(
  () =>
    `max(100%, ${columns.value.reduce((sum, column) => sum + Number(column.minWidth), 0)}px)`,
)

/** 将渲染函数绑定到行上下文。 */
function renderTask({ job }: JobRow) {
  return renderTaskCell(job, props.sourceLabel, openDetails, 'compact')
}
function renderState({ job }: JobRow) {
  return renderStateCell(job)
}
function renderPrinter({ job }: JobRow) {
  return renderPrinterCell(job, props.printerLabel, props.device, 'anomalies')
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
  const value = props.duration(job)
  return value === undefined
    ? renderCountCell(undefined)
    : h('span', { class: 'whitespace-nowrap tabular-nums text-ink-dim' }, value)
}

/** 根据可用性和筛选结果渲染空表及其后续操作。 */
function renderEmpty() {
  const filtered = props.hasFilters && props.hasJobs
  return renderJobEmpty({
    content: {
      action: filtered
        ? { labelKey: 'resetFilters', onClick: () => emit('resetFilters') }
        : undefined,
      titleKey: filtered ? 'noMatches' : 'empty',
    },
    retry: { onClick: () => emit('refresh'), refreshing: props.refreshing },
    status: props.status,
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
      :aria-label="label('history')"
      @sort-change="emit('sortChange', $event)"
    />
  </div>
  <job-actions-menu ref="menu" :rows="rows" variant="history" />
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
