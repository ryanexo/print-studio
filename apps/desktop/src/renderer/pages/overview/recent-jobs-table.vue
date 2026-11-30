<script setup lang="ts">
import type { PrimaryTableCol } from 'tdesign-vue-next'

import { Tag } from 'tdesign-vue-next'
import { computed, h } from 'vue'

import type { DesktopJob, ServerInfo } from '@/shared/contracts'

import { ClientEmptyValue } from '@/renderer/components'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { commonTableConfig } from '@/renderer/components/table-config'
import { trans } from '@/renderer/locales/runtime'
import { jobState, jobStatusTheme } from '@/renderer/services/job-console'

import { renderJobEmpty } from '../jobs/job-cells'
import { jobSourceLabel, jobTitle, label } from '../jobs/job-labels'

/** 展示最近任务并将详情导航交还给工作台。 */
const props = defineProps<{
  jobs: DesktopJob[]
  status: 'loading' | 'ready' | 'unavailable'
  trusts?: ServerInfo['trusts']
}>()

const emit = defineEmits<{ open: [job: DesktopJob] }>()

/** 在卡片中展示与任务表格一致的空状态。 */
const RecentJobsEmpty = () =>
  renderJobEmpty({ content: { titleKey: 'empty' }, status: 'ready' })

/** 打开所点击的最近任务详情。 */
function handleRowClick({ row }: { row: DesktopJob }): void {
  emit('open', row)
}

const columns = computed<PrimaryTableCol<DesktopJob>[]>(() => [
  {
    cell: (_v, { row }) =>
      h(
        'button',
        {
          class:
            'block max-w-full cursor-pointer truncate text-start font-medium focus-visible:outline-2 focus-visible:outline-accent',
          onClick: (event: MouseEvent) => {
            event.stopPropagation()
            emit('open', row)
          },
          title: jobTitle(row),
          type: 'button',
        },
        jobTitle(row),
      ),
    colKey: 'job',
    title: trans('client.overview.columns.job'),
  },
  {
    cell: (_v, { row }) =>
      h(
        'span',
        { class: 'block truncate text-ink-dim', title: row.printerName },
        row.printerName,
      ),
    colKey: 'printer',
    title: trans('client.overview.columns.printer'),
    width: 180,
  },
  {
    cell: (_v, { row }) =>
      h(
        'span',
        {
          class: 'block truncate text-ink-dim',
          title: jobSourceLabel(row.source, props.trusts),
        },
        jobSourceLabel(row.source, props.trusts),
      ),
    colKey: 'source',
    title: label('source'),
    width: 110,
  },
  {
    cell: (_v, { row }) =>
      h(
        'span',
        { class: 'whitespace-nowrap tabular-nums text-ink-dim' },
        new Date(row.createdAt).toLocaleString(),
      ),
    colKey: 'created',
    title: label('created'),
    width: 165,
  },
  {
    align: 'center',
    cell: (_v, { row }) =>
      row.pages === undefined
        ? h(ClientEmptyValue, { inline: true })
        : h('span', { class: 'tabular-nums text-ink-dim' }, row.pages),
    colKey: 'pages',
    title: label('pages'),
    width: 64,
  },
  {
    align: 'center',
    cell: (_v, { row }) =>
      row.copies === undefined
        ? h(ClientEmptyValue, { inline: true })
        : h('span', { class: 'tabular-nums text-ink-dim' }, row.copies),
    colKey: 'copies',
    title: label('copies'),
    width: 64,
  },
  {
    cell: (_v, { row }) =>
      h(
        Tag,
        {
          class: 'whitespace-nowrap',
          theme: jobStatusTheme(row),
          variant: 'light',
        },
        () => trans(`client.jobs.status.${jobState(row)}`),
      ),
    colKey: 'status',
    title: trans('client.overview.columns.status'),
    width: 120,
  },
  {
    cell: () =>
      h(ClientIcon, { class: 'size-4 text-ink-dim', name: 'chevron' }),
    colKey: 'action',
    width: 48,
  },
])
</script>

<template>
  <t-alert
    v-if="status === 'unavailable'"
    class="mx-4 my-3"
    theme="warning"
    :message="trans('client.overview.jobsUnavailable')"
  />
  <div v-if="jobs.length" class="min-w-0">
    <t-table
      v-bind="commonTableConfig"
      class="recent-jobs-table"
      :data="jobs"
      :columns="columns"
      row-class-name="cursor-pointer"
      table-content-width="max(100%, 56rem)"
      :aria-label="trans('client.overview.recentJobs')"
      @row-click="handleRowClick"
    />
  </div>
  <t-loading
    v-else-if="status === 'loading'"
    class="block px-4 py-8"
    :text="trans('client.overview.jobsLoading')"
  />
  <recent-jobs-empty v-else-if="status === 'ready'" />
</template>

<style scoped>
/* 在 TDesign 自带的滚动容器恢复滚动条，不给工作区增加第二层滚动。 */
.recent-jobs-table :deep(.t-table__content) {
  scrollbar-width: auto;
  scrollbar-color: var(--td-component-border) transparent;
}

.recent-jobs-table :deep(.t-table__content::-webkit-scrollbar) {
  width: 8px;
  height: 8px;
}

.recent-jobs-table :deep(.t-table__content::-webkit-scrollbar-thumb) {
  background: var(--td-component-border);
  border-radius: 999px;
}

.recent-jobs-table :deep(th) {
  white-space: nowrap;
}

/* 表格贴住卡片底边时去掉末行分隔线，避免与卡片边框形成双线。 */
.recent-jobs-table :deep(tbody tr:last-child td) {
  border-bottom: 0;
}
</style>
