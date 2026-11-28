<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import type { DesktopJob, JobAction, JobOverrides } from '@/shared/contracts'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { JobPanelMode } from './use-job-list'

import {
  canActOnJob,
  executionSeconds,
  isListedPrinter,
  isResubmitAction,
  isRunning,
  jobActions,
  printerState,
} from '../../services/job-console'
import { provideJobActions } from './job-actions-context'
import JobDetailsDrawer from './job-details-drawer.vue'
import { jobSourceLabel, jobTitle, label } from './job-labels'
import JobListToolbar from './job-list-toolbar.vue'
import JobOverview from './job-overview.vue'
import JobTable from './job-table.vue'
import { useJobList } from './use-job-list'

/** 将工作区任务快照、列表和操作入口组装成任务面板。 */
const props = defineProps<{
  mode: JobPanelMode
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'actOnJobs'
    | 'clearJobDetail'
    | 'dispatchMenuAction'
    | 'info'
    | 'jobDetail'
    | 'jobDetailStatus'
    | 'jobs'
    | 'jobsBusy'
    | 'jobsStatus'
    | 'jobStatistics'
    | 'jobsUpdatedAt'
    | 'printers'
    | 'printersStatus'
    | 'refreshJobDetail'
    | 'refreshJobs'
    | 'refreshPrinters'
    | 'requestedJobId'
    | 'run'
    | 'selectedPrinter'
    | 'viewLogs'
  >
}>()
const {
  actOnJobs,
  clearJobDetail,
  dispatchMenuAction,
  info,
  jobDetail,
  jobDetailStatus,
  jobs,
  jobsBusy,
  jobsStatus,
  jobStatistics,
  jobsUpdatedAt,
  printers,
  printersStatus,
  refreshJobDetail,
  refreshJobs,
  refreshPrinters,
  requestedJobId,
  run,
  selectedPrinter,
  viewLogs,
} = props.workspace
const actionDisabled = computed(
  () => jobsBusy.value || jobsStatus.value !== 'ready',
)
const refreshing = ref(false)
const detailId = ref('')
let detailTrigger: HTMLElement | undefined
const table = ref<InstanceType<typeof JobTable>>()
const refreshButton = ref<{ $el: HTMLButtonElement }>()
const now = ref(Date.now())
/** 优先使用实时列表中的任务快照，列表已不含该任务时使用详情快照。 */
const detail = computed(
  () =>
    jobs.value.find((job) => job.id === detailId.value) ??
    (jobDetail.value?.job.id === detailId.value
      ? jobDetail.value.job
      : undefined),
)
const liveJobs = computed(() => jobs.value.filter(isRunning))
const printersByName = computed(
  () => new Map(printers.value.map((printer) => [printer.name, printer])),
)
const {
  changeSort,
  changeStateFilter,
  changeTab,
  counts,
  offPageSelectionCount,
  page,
  pageSize,
  printerFilter,
  printerNames,
  resetFilters,
  rows,
  search,
  selected,
  selectedJobs,
  selectMetric,
  sort,
  statusFilter,
  tab,
  total,
} = useJobList(jobs, () => props.mode, jobPrinterLabel, sourceLabel)
const route = useRoute()
watch(
  () => [route.query.printer, route.query.tab],
  ([printer, tab]) => {
    resetFilters()
    if (typeof printer === 'string') {
      printerFilter.value = printer
    }
    if (tab === 'issues') {
      changeTab('issues')
    }
  },
  { immediate: true },
)

/** 关联当前授权快照，显示可确认的网页来源。 */
function sourceLabel(job: DesktopJob): string {
  return jobSourceLabel(job.source, info.value?.trusts)
}
const batchActions = computed(() =>
  selectedJobs.value.length
    ? jobActions.filter((action) =>
        selectedJobs.value.every(
          (job) =>
            canActOnJob(job, action) && canUseOriginalPrinter(job, action),
        ),
      )
    : [],
)
/** 累计统计中展示的指标；尚无已结束尝试时不显示平均耗时。 */
const statisticsMetrics = computed(() => {
  const value = jobStatistics.value
  if (!value) {
    return []
  }
  const metrics = [
    { key: 'total', value: String(value.total) },
    { key: 'submitted', value: String(value.submitted) },
    { key: 'failed', value: String(value.failed) },
  ]
  if (value.averageDurationMs !== undefined) {
    const seconds = value.averageDurationMs / 1000
    metrics.push({
      key: 'averageDuration',
      value: label('statistics.seconds', { value: seconds.toFixed(1) }),
    })
  }
  return metrics
})
let clockTimer: number | undefined
/** 显示实际执行耗时，不把排队时间混入其中；尚无耗时时返回空。 */
function duration(job: DesktopJob): string | undefined {
  const seconds = executionSeconds(
    job,
    isRunning(job) ? now.value : job.updatedAt,
  )
  if (seconds === undefined) {
    return undefined
  }
  return label('durationValue', {
    minutes: String(Math.floor(seconds / 60)),
    seconds: String(seconds % 60),
  })
}
/** 计算任务对应打印机的可见状态。 */
function device(job: DesktopJob): string {
  return printerState(
    printersByName.value.get(job.printerName),
    printersStatus.value === 'ready',
  )
}
/** 使用系统显示名称，同时保留队列名用于筛选。 */
function printerLabel(name: string): string {
  return printersByName.value.get(name)?.displayName || name
}
/** 不带覆盖参数的重新提交仅允许使用当前已确认的原打印机。 */
function canUseOriginalPrinter(job: DesktopJob, action: JobAction): boolean {
  return (
    !isResubmitAction(action) ||
    isListedPrinter(
      job.printerName,
      printers.value,
      printersStatus.value === 'ready',
    )
  )
}

/** 显示任务对应设备的名称。 */
function jobPrinterLabel(job: DesktopJob): string {
  return printerLabel(job.printerName)
}

/** 显示动作名称，需先选择设备时提示下一步。 */
function actionLabel(job: DesktopJob, action: JobAction): string {
  return label(
    canUseOriginalPrinter(job, action)
      ? `actions.${action}`
      : 'choosePrinterAction',
  )
}

/** 执行当前任务选择共同支持的操作。 */
function requestBatchAction(action: JobAction): void {
  if (!actionDisabled.value && batchActions.value.includes(action)) {
    void run(() => actOnJobs(action, selectedJobs.value))
  }
}

/** 手动刷新任务和打印机信息，不重置列表。 */
async function reload(): Promise<void> {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    await Promise.all([refreshJobs(), run(() => refreshPrinters(true))])
  } finally {
    refreshing.value = false
  }
}
/** 打开任务详情，并记住关闭后应恢复焦点的入口。 */
function openDetails(job: DesktopJob, trigger?: EventTarget | null): void {
  detailTrigger = trigger instanceof HTMLElement ? trigger : undefined
  table.value?.closeMenu()
  detailId.value = job.id
  void run(() => refreshJobDetail(job.id))
}

/** 关闭详情并将焦点还给原操作入口。 */
async function closeDetails(): Promise<void> {
  detailId.value = ''
  clearJobDetail()
  const trigger = detailTrigger
  detailTrigger = undefined
  await nextTick()
  await nextTick()
  if (detail.value) {
    return
  }
  if (trigger?.isConnected && !trigger.matches(':disabled')) {
    trigger.focus()
  } else {
    refreshButton.value?.$el.focus()
  }
}
/** 执行单任务操作，或先打开详情让用户选择当前设备。 */
function requestAction(
  action: JobAction,
  job: DesktopJob,
  overrides?: JobOverrides,
  trigger?: EventTarget | null,
): void {
  if (actionDisabled.value || !canActOnJob(job, action)) {
    return
  }
  if (
    isResubmitAction(action) &&
    !overrides &&
    !canUseOriginalPrinter(job, action)
  ) {
    openDetails(job, trigger)
    if (printersStatus.value !== 'ready') {
      void run(() => refreshPrinters(true))
    }
    return
  }
  void run(() => actOnJobs(action, [job], overrides))
}

provideJobActions({ actionDisabled, actionLabel, openDetails, requestAction })

/** 打开所选任务对应的设备或诊断日志。 */
async function navigate(target: 'logs' | 'printers'): Promise<void> {
  const job = detail.value
  const printer = job?.printerName
  detailId.value = ''
  clearJobDetail()
  if (target === 'printers') {
    selectedPrinter.value =
      printersStatus.value === 'ready' &&
      printer &&
      printersByName.value.has(printer)
        ? printer
        : ''
  }
  if (target === 'logs' && job) {
    await run(() => viewLogs(job.id))
    return
  }
  await run(() => dispatchMenuAction(target))
}
watch(
  [requestedJobId, jobs],
  ([id]) => {
    const target = id && jobs.value.find((job) => job.id === id)
    if (!target) {
      return
    }
    openDetails(target)
    requestedJobId.value = ''
  },
  { flush: 'post', immediate: true },
)
onMounted(() => {
  void run(() => refreshPrinters())
  clockTimer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onBeforeUnmount(() => {
  clearJobDetail()
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer)
  }
})
</script>

<template>
  <div class="min-w-0 text-ink">
    <div :inert="Boolean(detail)" class="grid min-w-0 gap-3">
      <header
        class="flex flex-wrap items-center justify-end gap-2 text-xs text-ink-dim"
      >
        <span>
          {{
            jobsStatus === 'ready' && jobsUpdatedAt
              ? label('lastUpdated', {
                  time: new Date(jobsUpdatedAt).toLocaleTimeString(),
                })
              : label(jobsStatus === 'loading' ? 'loadingShort' : 'offlineSync')
          }}
        </span>
        <t-button
          ref="refreshButton"
          variant="outline"
          :loading="refreshing"
          @click="reload"
        >
          {{ label(refreshing ? 'refreshing' : 'refresh') }}
        </t-button>
      </header>

      <t-card
        v-if="jobStatistics"
        class="min-w-0"
        :body-style="{ padding: '12px 16px' }"
      >
        <dl
          class="m-0 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-dim"
          :aria-label="label('statistics.title')"
        >
          <div
            v-for="metric in statisticsMetrics"
            :key="metric.key"
            class="flex gap-1"
          >
            <dt>{{ label(`statistics.${metric.key}`) }}</dt>
            <dd class="m-0 font-semibold text-ink tabular-nums">
              {{ metric.value }}
            </dd>
          </div>
        </dl>
      </t-card>

      <job-overview
        :counts="counts"
        :device="device"
        :live-jobs="liveJobs"
        :printer-label="jobPrinterLabel"
        :ready="jobsStatus === 'ready'"
        :status-filter="statusFilter"
        :tab="tab"
        @select-metric="selectMetric"
      />

      <t-card data-job-list class="min-w-0" :body-style="{ padding: '0' }">
        <job-list-toolbar
          v-model:search="search"
          v-model:printer-filter="printerFilter"
          :batch-actions="batchActions"
          :busy="jobsBusy"
          :counts="counts"
          :off-page-selection-count="offPageSelectionCount"
          :printer-name="printerLabel"
          :printer-names="printerNames"
          :ready="jobsStatus === 'ready'"
          :selected-count="selectedJobs.length"
          :status-filter="statusFilter"
          :tab="tab"
          @batch-action="requestBatchAction"
          @clear-selection="selected = []"
          @select-state="changeStateFilter"
          @select-tab="changeTab"
        />
        <job-table
          ref="table"
          v-model:selected="selected"
          :device="device"
          :duration="duration"
          :has-jobs="jobs.length > 0"
          :printer-label="jobPrinterLabel"
          :refreshing="refreshing"
          :rows="rows"
          :source-label="sourceLabel"
          :sort="sort"
          :status="jobsStatus"
          @refresh="reload"
          @reset-filters="resetFilters"
          @sort-change="changeSort"
        />
        <footer
          class="flex flex-wrap items-center justify-between gap-2 border-t border-edge px-3 py-2 text-xs text-ink-dim"
        >
          <span>{{ label('submittedNote') }}</span>
          <div
            v-if="rows.length"
            class="flex flex-wrap items-center gap-3 tabular-nums"
          >
            <t-pagination
              v-model="page"
              :total="total"
              :page-size="pageSize"
              :show-page-size="false"
              :max-page-btn="5"
            />
          </div>
        </footer>
      </t-card>
    </div>

    <job-details-drawer
      :job="detail"
      :attempts="jobDetail?.attempts ?? []"
      :events="jobDetail?.events ?? []"
      :detail-status="jobDetailStatus"
      :busy="jobsBusy"
      :duration="detail ? duration(detail) : undefined"
      :printers="printers"
      :printers-ready="printersStatus === 'ready'"
      :source-label="detail ? sourceLabel(detail) : ''"
      :stale="jobsStatus !== 'ready'"
      :title="detail ? jobTitle(detail) : ''"
      @action="requestAction"
      @close="closeDetails"
      @navigate="navigate"
      @refresh-printers="run(() => refreshPrinters(true))"
    />
  </div>
</template>
