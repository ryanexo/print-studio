<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type {
  DesktopJob,
  JobAction,
  JobEditInput,
  JobOverrides,
  JobReorderTarget,
} from '@/shared/contracts'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { ButtonGroup } from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import { printerState } from '../../services/job-console'
import { provideJobActions } from './job-actions-context'
import { waitingOrExecutionSeconds as queueSeconds } from './job-cells'
import JobDetailsDrawer from './job-details-drawer.vue'
import JobEditDialog from './job-edit-dialog.vue'
import { jobSourceLabel, jobTitle, label } from './job-labels'
import JobPreviewDialog from './job-preview-dialog.vue'
import QueueTable from './queue-table.vue'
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
const refreshing = ref(false)
const detailId = ref('')
let detailTrigger: HTMLElement | undefined
const table = ref<InstanceType<typeof QueueTable>>()
const refreshButton = ref<{ $el: HTMLButtonElement }>()
const searchField = ref<HTMLElement>()
const now = ref(Date.now())
const editTarget = ref<DesktopJob>()
const editSaving = ref(false)
const previewTarget = ref<DesktopJob>()
const previewAttempt = ref('')
const previewLoad = ref<() => Promise<null | string>>(async () => null)
let previewTrigger: HTMLElement | undefined
let editTrigger: HTMLElement | undefined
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
const {
  activeJobs,
  batchActions,
  canMove,
  counts,
  filtered,
  hasFilters,
  maxPosition,
  search,
  selected,
  selectedJobs,
  stateFilter,
} = useQueueList(jobs, printerLabel, sourceLabel)
const actionDisabled = computed(
  () => jobsBusy.value || jobsStatus.value !== 'ready',
)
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

/** 关联当前授权快照，显示可确认的网页来源。 */
function resetFilters(): void {
  search.value = ''
  stateFilter.value = 'all'
}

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
  if (!job || editSaving.value) {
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
    await run(() => viewLogs(job.id))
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
})
onBeforeUnmount(() => {
  clearJobDetail()
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer)
  }
})
/** 详情抽屉只接受进行中的任务。 */
function isQueueTarget(job: DesktopJob): boolean {
  return ['previewing', 'queued', 'rendering', 'submitting'].includes(
    job.status,
  )
}

const stateChips = computed(() => {
  const states = ['all', 'waiting', 'running', 'paused'] as const
  return states.map((state) => {
    return {
      count: counts.value[state],
      key: state,
      label: label(
        state === 'all' ? 'queueStates.all' : `queueStates.${state}`,
      ),
    }
  })
})
/** 点击状态摘要切换筛选；再次点击回到全部。 */
function selectState(key: 'all' | QueueStateKey): void {
  stateFilter.value = stateFilter.value === key ? 'all' : key
}

type QueueStateKey = (typeof queueStates)[number]
</script>

<template>
  <div class="min-w-0 text-ink">
    <div
      :inert="Boolean(detail || editTarget || previewTarget)"
      class="grid min-w-0 gap-3"
    >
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

      <div
        class="flex flex-wrap items-center gap-2"
        role="group"
        :aria-label="label('filters')"
      >
        <t-button
          v-for="chip in stateChips"
          :key="chip.key"
          :aria-pressed="stateFilter === chip.key"
          :data-job-metric="chip.key"
          class="h-auto! justify-start! px-3! py-2! text-left aria-pressed:border-accent! aria-pressed:bg-accent-soft!"
          :theme="chip.key === 'paused' && chip.count ? 'warning' : 'default'"
          variant="outline"
          @click="selectState(chip.key)"
        >
          <span class="grid gap-1">
            <span class="text-xs">{{ chip.label }}</span>
            <strong
              v-if="jobsStatus === 'ready'"
              class="text-xl leading-tight font-semibold tabular-nums"
            >
              {{ chip.count }}
            </strong>
            <t-loading v-else size="small" class="h-6 w-6!" />
          </span>
        </t-button>
        <label ref="searchField" class="ml-auto w-56 min-w-0">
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

      <t-card data-job-list class="min-w-0" :body-style="{ padding: '0' }">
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
          :has-filters="hasFilters"
          :has-jobs="activeJobs.length > 0"
          :max-position="maxPosition"
          :printer-label="printerLabel"
          :refreshing="refreshing"
          :rows="filtered"
          :source-label="sourceLabel"
          :status="jobsStatus"
          @refresh="reload"
          @reset-filters="resetFilters"
        />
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
      @edit="requestEdit"
      @navigate="navigate"
      @preview="previewAttemptArtifact"
      @refresh-printers="run(() => refreshPrinters(true))"
    />

    <job-edit-dialog
      v-if="editTarget"
      :key="editTarget.id"
      :busy="editSaving || jobsBusy"
      :job="editTarget"
      :printers="printers"
      :printers-status="printersStatus"
      @cancel="closeEdit"
      @confirm="confirmEdit"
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
