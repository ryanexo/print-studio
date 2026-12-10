<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type {
  DesktopJob,
  JobAction,
  JobEditInput,
  JobOverrides,
  JobReorderTarget,
} from '../../../shared/contracts'
import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { JobEmptyContent } from './job-cells'

import { ButtonGroup, ClientHeading } from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import { printerState } from '../../services/job-console'
import { provideJobActions } from './job-actions-context'
import { waitingOrExecutionSeconds as queueSeconds } from './job-cells'
import JobDetailsDrawer from './job-details-drawer.vue'
import JobEditDialog from './job-edit-dialog.vue'
import { jobSourceLabel, label } from './job-labels'
import JobPreviewDialog from './job-preview-dialog.vue'
import QueueTable from './queue-table.vue'
import { useJobArtifactPreview } from './use-job-artifact-preview'
import { queueStates, useQueueList } from './use-queue-list'

/** 组装进行中任务的实时队列、操作与详情。 */
const props = defineProps<{
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'actOnJobs'
    | 'clearJobDetail'
    | 'dispatchMenuAction'
    | 'editJob'
    | 'info'
    | 'jobDetail'
    | 'jobDetailStatus'
    | 'jobs'
    | 'jobsBusy'
    | 'jobsStatus'
    | 'jobsUpdatedAt'
    | 'loadJobArtifact'
    | 'loadJobPreview'
    | 'printers'
    | 'printersStatus'
    | 'refreshJobDetail'
    | 'refreshJobs'
    | 'refreshPrinters'
    | 'reorderJob'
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
  editJob,
  info,
  jobDetail,
  jobDetailStatus,
  jobs,
  jobsBusy,
  jobsStatus,
  jobsUpdatedAt,
  loadJobArtifact,
  loadJobPreview,
  printers,
  printersStatus,
  refreshJobDetail,
  refreshJobs,
  refreshPrinters,
  reorderJob,
  requestedJobId,
  run,
  selectedPrinter,
  viewLogs,
} = props.workspace
const queueRefreshIntervalMs = 15_000
const refreshing = ref(false)
let refreshTimer: number | undefined
let queueRefresh: Promise<boolean> | undefined
const detailId = ref('')
let detailTrigger: HTMLElement | undefined
const table = ref<InstanceType<typeof QueueTable>>()
const refreshButton = ref<{ $el: HTMLButtonElement }>()
const searchField = ref<HTMLElement>()
const stateGroup = ref<{ $el: HTMLElement }>()
const now = ref(Date.now())
const editTarget = ref<DesktopJob>()
const editSaving = ref(false)
const editStale = computed(() => {
  const target = editTarget.value
  if (!target) {
    return false
  }
  const current = jobs.value.find(({ id }) => id === target.id)
  return current?.status !== 'queued' || current.sequence !== target.sequence
})
let editTrigger: HTMLElement | undefined
/** 优先使用实时列表中的任务快照，列表已不含该任务时使用详情快照。 */
const detail = computed(
  () =>
    jobs.value.find((job) => job.id === detailId.value) ??
    (jobDetail.value?.job.id === detailId.value
      ? jobDetail.value.job
      : undefined),
)
const { closePreview, preview, previewAttemptArtifact, requestPreview } =
  useJobArtifactPreview({
    focusFallback: () =>
      detail.value
        ? document.getElementById('job-details-title')
        : refreshButton.value?.$el,
    loadJobArtifact,
    loadJobPreview,
  })
const printersByName = computed(
  () => new Map(printers.value.map((printer) => [printer.name, printer])),
)
const {
  batchActions,
  canMove,
  counts,
  maxPosition,
  offPageSelectionCount,
  page,
  pageSize,
  rows,
  search,
  selected,
  selectedJobs,
  stateFilter,
  total,
} = useQueueList(jobs, printerLabel, sourceLabel)
const actionDisabled = computed(
  () => jobsBusy.value || jobsStatus.value !== 'ready',
)

const stateOptions = ['all', ...queueStates] as const
const empty = computed<JobEmptyContent>(() => {
  if (!counts.value.all) {
    return {
      titleKey: jobs.value.length ? 'queueIdle' : 'queueEmpty',
    }
  }
  if (!counts.value[stateFilter.value]) {
    return {
      action: { labelKey: 'showAllQueueStates', onClick: showAllStates },
      titleKey: 'queueCategoryEmpty',
    }
  }
  return {
    action: { labelKey: 'clearQueueSearch', onClick: clearSearch },
    titleKey: 'queueSearchEmpty',
  }
})

/** 返回全部任务并将焦点移到生效的状态筛选项。 */
async function showAllStates(): Promise<void> {
  stateFilter.value = 'all'
  await nextTick()
  focusState('all')
}

/** 聚焦指定状态标签。 */
function focusState(state: (typeof stateOptions)[number]): void {
  stateGroup.value?.$el
    .querySelector<HTMLElement>(`[data-job-state-filter="${state}"]`)
    ?.focus()
}

/** 用方向键切换相邻状态；激活按键由单选组件处理。 */
function handleStateKeydown(event: KeyboardEvent): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
    return
  }
  const target = event.target
  if (!(target instanceof HTMLElement)) {
    return
  }
  const index = stateOptions.findIndex(
    (state) => state === target.dataset.jobStateFilter,
  )
  if (index < 0) {
    return
  }
  event.preventDefault()
  const offset = event.key === 'ArrowLeft' ? -1 : 1
  const state =
    stateOptions[(index + offset + stateOptions.length) % stateOptions.length]
  if (state) {
    stateFilter.value = state
    focusState(state)
  }
}

/** 清空搜索词并把焦点移回搜索框。 */
async function clearSearch(): Promise<void> {
  search.value = ''
  await focusSearch()
}

/** 关联当前授权快照，显示可确认的网页来源。 */
function sourceLabel(job: DesktopJob): string {
  return jobSourceLabel(job.source, info.value?.trusts)
}
/** 使用系统显示名称，同时保留队列名用于筛选。 */
function printerLabel(job: DesktopJob): string {
  return (
    printersByName.value.get(job.printerName)?.displayName || job.printerName
  )
}
/** 计算任务对应打印机的可见状态。 */
function device(job: DesktopJob): string {
  return printerState(
    printersByName.value.get(job.printerName),
    printersStatus.value === 'ready',
  )
}
let clockTimer: number | undefined
/** 等待中的任务显示等待时长，执行中的任务显示执行耗时。 */
function duration(job: DesktopJob): string | undefined {
  const seconds = queueSeconds(job, now.value)
  if (seconds === undefined) {
    return undefined
  }
  const value = label('durationValue', {
    minutes: String(Math.floor(seconds / 60)),
    seconds: String(seconds % 60),
  })
  return job.status === 'queued' ? label('waitingValue', { value }) : value
}

/** 显示动作名称。 */
function actionLabel(job: DesktopJob, action: JobAction): string {
  return label(`actions.${action}`)
}

/** 执行当前任务选择共同支持的操作。 */
function requestBatchAction(action: JobAction): void {
  if (!actionDisabled.value && batchActions.value.includes(action)) {
    void run(() => actOnJobs(action, selectedJobs.value))
  }
}

/** 清除选中后把焦点移回搜索框。 */
async function clearSelection(): Promise<void> {
  selected.value = []
  await focusSearch()
}

/** 将焦点移到搜索输入框。 */
async function focusSearch(): Promise<void> {
  await nextTick()
  searchField.value?.querySelector('input')?.focus()
}

/** 手动刷新任务和打印机信息，不重置列表。 */
async function reload(): Promise<void> {
  if (refreshing.value) {
    return
  }
  refreshing.value = true
  try {
    await Promise.all([refreshQueue(), run(() => refreshPrinters(true))])
  } finally {
    refreshing.value = false
  }
}
/** 复用本页正在进行的队列刷新请求。 */
function refreshQueue(): Promise<boolean> {
  queueRefresh ??= refreshJobs().finally(() => {
    queueRefresh = undefined
  })
  return queueRefresh
}

/** 在页面可见时补查队列，避免与本页刷新或任务操作重叠。 */
function pollQueue(): void {
  if (
    document.hidden ||
    queueRefresh ||
    refreshing.value ||
    jobsBusy.value ||
    jobsStatus.value === 'loading'
  ) {
    return
  }
  void refreshQueue()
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
/** 执行单任务状态操作；进行中页面不提供重新提交。 */
function requestAction(
  action: JobAction,
  job: DesktopJob,
  overrides?: JobOverrides,
  _trigger?: EventTarget | null,
): void {
  if (actionDisabled.value || overrides) {
    return
  }
  void run(() => actOnJobs(action, [job]))
}
/** 打开编辑弹层，记录关闭后恢复焦点的入口。 */
function requestEdit(job: DesktopJob, trigger?: EventTarget | null): void {
  editTrigger = trigger instanceof HTMLElement ? trigger : undefined
  editTarget.value = job
}
/** 保存编辑；失败时保留弹层内的修改。 */
async function confirmEdit(update: JobEditInput): Promise<void> {
  const job = editTarget.value
  if (!job || editSaving.value || editStale.value) {
    return
  }
  editSaving.value = true
  try {
    if (await editJob(job, update)) {
      await closeEdit()
    }
  } finally {
    editSaving.value = false
  }
}
/** 关闭编辑弹层并恢复焦点。 */
async function closeEdit(): Promise<void> {
  editTarget.value = undefined
  const trigger = editTrigger
  editTrigger = undefined
  await nextTick()
  if (trigger?.isConnected && !trigger.matches(':disabled')) {
    trigger.focus()
  } else {
    refreshButton.value?.$el.focus()
  }
}
/** 调整任务在队列中的位置。 */
function requestReorder(job: DesktopJob, target: JobReorderTarget): void {
  if (actionDisabled.value) {
    return
  }
  if (target !== 'top' && !canMove(job, target)) {
    return
  }
  void run(() => reorderJob(job.id, target))
}

provideJobActions({
  actionDisabled,
  actionLabel,
  openDetails,
  requestAction,
  requestEdit,
  requestPreview,
  requestReorder,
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
    await run(() => viewLogs({ search: job.id }))
    return
  }
  await run(() => dispatchMenuAction(target))
}
/** 命令面板与概览页投递的任务标识只在队列中生效。 */
watch(
  [requestedJobId, jobs],
  ([id]) => {
    const target =
      id && jobs.value.find((job) => job.id === id && isQueueTarget(job))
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
  refreshTimer = window.setInterval(
    () => void pollQueue(),
    queueRefreshIntervalMs,
  )
})
onBeforeUnmount(() => {
  clearJobDetail()
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer)
  }
  if (refreshTimer !== undefined) {
    window.clearInterval(refreshTimer)
  }
})
/** 详情抽屉只接受进行中的任务。 */
function isQueueTarget(job: DesktopJob): boolean {
  return ['previewing', 'queued', 'rendering', 'submitting'].includes(
    job.status,
  )
}
</script>

<template>
  <div class="min-w-0 text-ink">
    <div
      :inert="Boolean(detail || editTarget || preview)"
      class="grid min-w-0 gap-3"
    >
      <header class="flex flex-wrap items-center justify-between gap-3">
        <client-heading :title="label('queue')" />
        <div class="flex flex-wrap items-center gap-3 text-xs text-ink-dim">
          <span class="tabular-nums">
            {{
              jobsStatus === 'ready' && jobsUpdatedAt
                ? label('lastUpdated', {
                    time: new Date(jobsUpdatedAt).toLocaleTimeString(),
                  })
                : label(
                    jobsStatus === 'loading' ? 'loadingShort' : 'offlineSync',
                  )
            }}
          </span>
          <t-button
            ref="refreshButton"
            theme="default"
            variant="outline"
            :loading="refreshing"
            @click="reload"
          >
            <template v-if="!refreshing" #icon>
              <client-icon name="refresh" class="size-4" />
            </template>
            {{ label(refreshing ? 'refreshing' : 'refresh') }}
          </t-button>
        </div>
      </header>

      <t-card data-job-list class="min-w-0" :body-style="{ padding: '0' }">
        <div
          class="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-edge px-3 py-2"
        >
          <t-radio-group
            ref="stateGroup"
            v-model="stateFilter"
            role="radiogroup"
            name="queue-state"
            variant="default-filled"
            :aria-label="label('filters')"
            @keydown="handleStateKeydown"
          >
            <t-radio-button
              v-for="state in stateOptions"
              :key="state"
              class="focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              :data-job-state-filter="state"
              :value="state"
            >
              <span class="inline-flex items-center gap-1.5">
                {{ label(`queueStates.${state}`) }}
                <span v-if="jobsStatus === 'ready'" class="tabular-nums">
                  {{ counts[state] }}
                </span>
              </span>
            </t-radio-button>
          </t-radio-group>
          <label ref="searchField" class="ms-auto w-60 max-w-full min-w-0">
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
                  .filter((action) => action !== 'cancel')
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
              v-if="batchActions.includes('cancel')"
              class="flex shrink-0 items-center gap-2 border-s border-edge ps-3"
              data-job-batch-danger
            >
              <span class="text-danger">{{ label('batchCancelHint') }}</span>
              <button-group
                :actions="[
                  {
                    id: 'job-batch-cancel',
                    onClick: () => requestBatchAction('cancel'),
                    text: label('actions.cancel'),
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
        <queue-table
          ref="table"
          v-model:selected="selected"
          :device="device"
          :duration="duration"
          :empty="empty"
          :max-position="maxPosition"
          :printer-label="printerLabel"
          :rows="rows"
          :source-label="sourceLabel"
          :status="jobsStatus"
        />
        <footer
          v-if="total > pageSize"
          data-queue-pagination
          class="flex justify-end px-3 py-2 tabular-nums"
        >
          <t-pagination
            v-model="page"
            :total="total"
            :page-size="pageSize"
            :show-page-size="false"
            :max-page-btn="5"
          />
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
      @action="(action, job) => requestAction(action, job)"
      @close="closeDetails"
      @edit="requestEdit"
      @navigate="navigate"
      @preview="
        (attempt, trigger) =>
          detail && previewAttemptArtifact(detail, attempt, trigger)
      "
    />

    <job-edit-dialog
      v-if="editTarget"
      :key="editTarget.id"
      :busy="editSaving || jobsBusy"
      :job="editTarget"
      :stale="editStale"
      :printers="printers"
      :printers-status="printersStatus"
      @cancel="closeEdit"
      @confirm="confirmEdit"
      @refresh-printers="run(() => refreshPrinters(true))"
    />

    <job-preview-dialog
      v-if="preview"
      :key="preview.key"
      :load="preview.load"
      :title="preview.title"
      @close="closePreview"
    />
  </div>
</template>
