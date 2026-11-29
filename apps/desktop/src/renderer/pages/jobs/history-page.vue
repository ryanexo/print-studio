<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import type { DesktopJob, JobAction, JobOverrides } from '@/shared/contracts'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { ButtonGroup } from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import {
  canActOnJob,
  executionSeconds,
  isResubmitAction,
  printerState,
} from '../../services/job-console'
import HistoryTable from './history-table.vue'
import { provideJobActions } from './job-actions-context'
import JobDetailsDrawer from './job-details-drawer.vue'
import { jobSourceLabel, jobTitle, label } from './job-labels'
import JobPreviewDialog from './job-preview-dialog.vue'
import JobStatisticsCard from './job-statistics-card.vue'
import {
  canUseOriginalPrinter,
  historyStates,
  useHistoryList,
} from './use-history-list'

/** 组装任务历史的筛选、统计、批量操作与详情。 */
const props = defineProps<{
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
    | 'loadJobArtifact'
    | 'loadJobPreview'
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
  loadJobArtifact,
  loadJobPreview,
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
const refreshing = ref(false)
const detailId = ref('')
let detailTrigger: HTMLElement | undefined
const table = ref<InstanceType<typeof HistoryTable>>()
const refreshButton = ref<{ $el: HTMLButtonElement }>()
const searchField = ref<HTMLElement>()
const previewTarget = ref<DesktopJob>()
const previewAttempt = ref('')
const previewLoad = ref<() => Promise<null | string>>(async () => null)
let previewTrigger: HTMLElement | undefined
/** 优先使用实时列表中的任务快照，列表已不含该任务时使用详情快照。 */
const detail = computed(
  () =>
    jobs.value.find((job) => job.id === detailId.value) ??
    (jobDetail.value?.job.id === detailId.value
      ? jobDetail.value.job
      : undefined),
)
const printersByName = computed(
  () => new Map(printers.value.map((printer) => [printer.name, printer])),
)
/** 关联当前授权快照，显示可确认的网页来源。 */
function sourceLabel(job: DesktopJob): string {
  return jobSourceLabel(job.source, info.value?.trusts)
}
/** 使用系统显示名称，同时保留队列名用于筛选。 */
function printerLabel(name: string): string {
  return printersByName.value.get(name)?.displayName || name
}
/** 显示任务对应设备的名称。 */
function jobPrinterLabel(job: DesktopJob): string {
  return printerLabel(job.printerName)
}
/** 预览弹层的标题；查看指定尝试时附带尝试序号。 */
const previewTitle = computed(() => {
  const job = previewTarget.value
  if (!job) {
    return ''
  }
  return previewAttempt.value
    ? label('previewAttemptTitle', {
        attempt: previewAttempt.value,
        name: jobTitle(job),
      })
    : label('previewTitle', { name: jobTitle(job) })
})
/** 计算任务对应打印机的可见状态。 */
function device(job: DesktopJob): string {
  return printerState(
    printersByName.value.get(job.printerName),
    printersStatus.value === 'ready',
  )
}
/** 显示已结束任务的执行耗时。 */
function duration(job: DesktopJob): string | undefined {
  const seconds = executionSeconds(job, job.updatedAt)
  if (seconds === undefined) {
    return undefined
  }
  return label('durationValue', {
    minutes: String(Math.floor(seconds / 60)),
    seconds: String(seconds % 60),
  })
}
/** 显示动作名称，需先选择设备时提示下一步。 */
function actionLabel(job: DesktopJob, action: JobAction): string {
  return label(
    canUseOriginalPrinter(
      job,
      action,
      printers.value,
      printersStatus.value === 'ready',
    )
      ? `actions.${action}`
      : 'choosePrinterAction',
  )
}
const actionDisabled = computed(
  () => jobsBusy.value || jobsStatus.value !== 'ready',
)
const {
  batchActions,
  changeSort,
  doneJobs,
  hasFilters,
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
  sort,
  statusFilter,
  total,
} = useHistoryList(jobs, jobPrinterLabel, sourceLabel)
const route = useRoute()
/** 侧栏「任务异常」入口通过查询参数预置异常筛选。 */
watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'issues') {
      statusFilter.value = 'issues'
    } else if (tab === undefined) {
      statusFilter.value = 'all'
    }
  },
  { immediate: true },
)
/** 打印机管理投递的关联任务查询预置打印机筛选。 */
watch(
  () => route.query.printer,
  (printer) => {
    if (typeof printer === 'string') {
      printerFilter.value = printer
    } else if (printer === undefined) {
      printerFilter.value = ''
    }
  },
  { immediate: true },
)

/** 执行当前任务选择共同支持的操作。 */
function requestBatchAction(action: JobAction): void {
  if (!actionDisabled.value && batchActions.value.includes(action)) {
    void run(() => actOnJobs(action, selectedJobs.value))
  }
}

/** 清除选中后把焦点移回搜索框。 */
async function clearSelection(): Promise<void> {
  selected.value = []
  await nextTick()
  searchField.value?.querySelector('input')?.focus()
}

/** 手动刷新任务和打印机信息，不重置筛选。 */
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
    !canUseOriginalPrinter(
      job,
      action,
      printers.value,
      printersStatus.value === 'ready',
    )
  ) {
    openDetails(job, trigger)
    if (printersStatus.value !== 'ready') {
      void run(() => refreshPrinters(true))
    }
    return
  }
  void run(() => actOnJobs(action, [job], overrides))
}
/** 打开最新产物的预览弹层。 */
function requestPreview(job: DesktopJob, trigger?: EventTarget | null): void {
  previewTrigger = trigger instanceof HTMLElement ? trigger : undefined
  previewAttempt.value = ''
  previewLoad.value = () => loadJobPreview(job.id)
  previewTarget.value = job
}
/** 从详情抽屉打开指定尝试的产物预览。 */
function previewAttemptArtifact(attempt: {
  attemptNumber: number
  id: string
}): void {
  const job = detail.value
  if (!job) {
    return
  }
  previewAttempt.value = String(attempt.attemptNumber)
  previewLoad.value = () => loadJobArtifact(job.id, attempt.id)
  previewTrigger = undefined
  previewTarget.value = job
}
/** 关闭预览并恢复焦点。 */
async function closePreview(): Promise<void> {
  previewTarget.value = undefined
  previewAttempt.value = ''
  const trigger = previewTrigger
  previewTrigger = undefined
  await nextTick()
  if (trigger?.isConnected && !trigger.matches(':disabled')) {
    trigger.focus()
  } else {
    refreshButton.value?.$el.focus()
  }
}

provideJobActions({
  actionDisabled,
  actionLabel,
  openDetails,
  requestAction,
  requestEdit: () => {},
  requestPreview,
  requestReorder: () => {},
})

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
/** 命令面板与概览页投递的任务标识只在历史中生效。 */
watch(
  [requestedJobId, jobs],
  ([id]) => {
    const target =
      id && jobs.value.find((job) => job.id === id && isHistoryTarget(job))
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
})
onBeforeUnmount(() => {
  clearJobDetail()
})
/** 详情抽屉只接受终态任务。 */
function isHistoryTarget(job: DesktopJob): boolean {
  return ['canceled', 'failed', 'submitted', 'unknown'].includes(job.status)
}
const statusOptions = computed(() => {
  return historyStates.map((state) => {
    return {
      label: label(state === 'all' ? 'allStates' : `historyStates.${state}`),
      value: state,
    }
  })
})
/** 将表单选项转换为历史页的筛选状态。 */
function selectHistoryState(value: unknown): void {
  statusFilter.value = historyStates.find((state) => state === value) ?? 'all'
}
</script>

<template>
  <div class="min-w-0 text-ink">
    <div :inert="Boolean(detail || previewTarget)" class="grid min-w-0 gap-3">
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

      <job-statistics-card :statistics="jobStatistics" />

      <t-card data-job-list class="min-w-0" :body-style="{ padding: '0' }">
        <div
          class="flex flex-wrap items-center gap-2 border-b border-edge px-3 py-2.5"
        >
          <label ref="searchField" class="min-w-44 flex-1">
            <span class="sr-only">{{ label('search') }}</span>
            <t-input
              v-model="search"
              type="search"
              :placeholder="label('search')"
              clearable
            >
              <template #prefix-icon>
                <client-icon name="search" class="size-3.5" />
              </template>
            </t-input>
          </label>
          <label class="w-36 min-w-0">
            <span class="sr-only">{{ label('printer') }}</span>
            <t-select
              v-model="printerFilter"
              :input-props="{ placeholder: label('allPrinters') }"
            >
              <t-option value="" :label="label('allPrinters')" />
              <t-option
                v-for="name in printerNames"
                :key="name"
                :value="name"
                :label="printerLabel(name)"
              />
            </t-select>
          </label>
          <label class="w-32 min-w-0">
            <span class="sr-only">{{ label('state') }}</span>
            <t-select
              :model-value="statusFilter"
              data-job-state-filter
              :input-props="{ placeholder: label('allStates') }"
              @change="selectHistoryState"
            >
              <t-option
                v-for="option in statusOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </t-select>
          </label>
        </div>
        <section
          v-if="selectedJobs.length"
          :aria-label="label('batchToolbar')"
          class="flex min-w-0 flex-wrap items-center gap-3 border-b border-edge bg-panel-2 px-3 py-2 text-sm whitespace-nowrap text-ink"
          data-job-batch-toolbar
        >
          <div aria-live="polite" class="flex shrink-0 items-baseline gap-2">
            <strong class="font-semibold tabular-nums">
              {{ label('selected', { count: String(selectedJobs.length) }) }}
            </strong>
            <span v-if="offPageSelectionCount" class="text-ink-dim">
              {{
                label('selectedOffPage', {
                  count: String(offPageSelectionCount),
                })
              }}
            </span>
          </div>
          <p
            v-if="jobsBusy || jobsStatus !== 'ready' || !batchActions.length"
            class="m-0 text-ink-dim"
            role="status"
          >
            {{
              label(
                jobsBusy
                  ? 'batchBusy'
                  : jobsStatus !== 'ready'
                    ? 'batchUnavailable'
                    : 'noCommonActions',
              )
            }}
          </p>
          <template v-else>
            <button-group
              :actions="
                batchActions
                  .filter(
                    (action) => action === 'reprint' || action === 'retry',
                  )
                  .map((action) => ({
                    id: `job-batch-${action}`,
                    onClick: () => requestBatchAction(action),
                    text: label(`actions.${action}`),
                    theme: 'default',
                    variant: 'outline',
                  }))
              "
              :disabled="jobsBusy || jobsStatus !== 'ready'"
              :wrap="false"
            />
            <div
              v-if="batchActions.includes('remove')"
              class="flex shrink-0 items-center gap-2 border-s border-edge ps-3"
              data-job-batch-danger
            >
              <span class="text-danger">{{ label('batchRemoveHint') }}</span>
              <button-group
                :actions="[
                  {
                    id: 'job-batch-remove',
                    onClick: () => requestBatchAction('remove'),
                    text: label('actions.remove'),
                    theme: 'danger',
                    variant: 'outline',
                  },
                ]"
                :disabled="jobsBusy || jobsStatus !== 'ready'"
                :wrap="false"
              />
            </div>
          </template>
          <div class="ms-auto shrink-0">
            <t-button
              :disabled="jobsBusy"
              size="medium"
              theme="default"
              variant="text"
              @click="clearSelection"
            >
              {{ label('clearSelection') }}
            </t-button>
          </div>
        </section>
        <history-table
          ref="table"
          v-model:selected="selected"
          :device="device"
          :duration="duration"
          :has-filters="hasFilters"
          :has-jobs="doneJobs.length > 0"
          :printer-label="jobPrinterLabel"
          :refreshing="refreshing"
          :rows="rows"
          :sort="sort"
          :source-label="sourceLabel"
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
      @preview="previewAttemptArtifact"
      @refresh-printers="run(() => refreshPrinters(true))"
    />

    <job-preview-dialog
      v-if="previewTarget"
      :key="`${previewTarget.id}-${previewAttempt}`"
      :load="previewLoad"
      :title="previewTitle"
      @close="closePreview"
    />
  </div>
</template>
