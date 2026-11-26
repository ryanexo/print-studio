<script setup lang="ts">
import type {
  PopupInstanceFunctions,
  PrimaryTableCol,
  RadioValue,
  SortInfo,
  TableRowData,
} from 'tdesign-vue-next'

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { DesktopJob, JobAction, JobOverrides } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import ClientIcon from '@/renderer/ui/client-icon.vue'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { JobOverviewState, JobTab } from '../../job-console'

import {
  canActOnJob,
  executionSeconds,
  isListedPrinter,
  isResubmitAction,
  isRunning,
  jobActions,
  jobCategory,
  jobOverviewState,
  jobOverviewStates,
  jobStatusTheme,
  printerState,
  jobTabs as tabs,
} from '../../job-console'
import JobDetailsDrawer from './job-details-drawer.vue'
import JobProgress from './job-progress.vue'

/** 将任务快照组织成高密度的实时控制台。 */
const props = defineProps<{
  mode: 'history' | 'jobs' | 'queue'
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  actOnJobs,
  dispatchMenuAction,
  jobs,
  jobsBusy,
  jobsStatus,
  jobsUpdatedAt,
  printers,
  printersStatus,
  refreshJobs,
  refreshPrinters,
  requestedJobId,
  run,
  selectedPrinter,
} = props.workspace
const metrics = ['all', 'running', 'waiting', 'submitted', 'failed'] as const
type Metric = (typeof metrics)[number]
const stateTab: Record<JobOverviewState, Exclude<JobTab, 'all'>> = {
  canceled: 'done',
  failed: 'issues',
  running: 'active',
  submitted: 'done',
  unknown: 'issues',
  waiting: 'active',
}
const search = ref('')
const printerFilter = ref('')
const defaultSort: SortInfo = { descending: true, sortBy: 'created' }
const sort = ref<SortInfo | undefined>({ ...defaultSort })
const statusFilter = ref<'all' | JobOverviewState>('all')
const actionDisabled = computed(
  () => jobsBusy.value || jobsStatus.value !== 'ready',
)
const tab = ref<JobTab>('all')
const selected = ref<(number | string)[]>([])
const page = ref(1)
const pageSize = 10
const detailId = ref('')
const contextJobId = ref('')
const contextPopup = ref<PopupInstanceFunctions>()
const contextPlacement = ref<'bottom-left' | 'bottom-right'>('bottom-left')
const contextMenu = ref<HTMLElement>()
const contextPosition = ref({ left: '0px', top: '0px' })
let menuTrigger: HTMLElement | undefined
let detailTrigger: HTMLElement | undefined
const refreshing = ref(false)
const now = ref(Date.now())
const detail = computed(() =>
  jobs.value.find((job) => job.id === detailId.value),
)
const liveJobs = computed(() => jobs.value.filter(isRunning))
const printersByName = computed(
  () => new Map(printers.value.map((printer) => [printer.name, printer])),
)
const printerNames = computed(() =>
  [...new Set(jobs.value.map((job) => job.printerName))].sort(),
)
const counts = computed(() => {
  const result: Record<JobOverviewState | JobTab, number> = {
    active: 0,
    all: jobs.value.length,
    canceled: 0,
    done: 0,
    failed: 0,
    issues: 0,
    running: 0,
    submitted: 0,
    unknown: 0,
    waiting: 0,
  }
  for (const job of jobs.value) {
    result[jobCategory(job)]++
    result[jobOverviewState(job)]++
  }
  return result
})
const metricState: Record<Metric, JobOverviewState | undefined> = {
  all: undefined,
  failed: 'failed',
  running: 'running',
  submitted: 'submitted',
  waiting: 'waiting',
}
const filtered = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return jobs.value
    .filter((job) => {
      if (
        statusFilter.value !== 'all' &&
        jobOverviewState(job) !== statusFilter.value
      ) {
        return false
      }
      if (tab.value !== 'all' && tab.value !== jobCategory(job)) {
        return false
      }
      if (printerFilter.value && printerFilter.value !== job.printerName) {
        return false
      }
      return (
        !query ||
        [
          job.name,
          job.id,
          job.printerName,
          printerLabel(job),
          job.source,
          job.error,
        ].some((field) => field?.toLocaleLowerCase().includes(query))
      )
    })
    .sort(compareJobs)
})
const pageCount = computed(() =>
  Math.max(1, Math.ceil(filtered.value.length / pageSize)),
)
const rows = computed(() =>
  filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)
const selectedJobs = computed(() =>
  filtered.value.filter((job) => selected.value.includes(job.id)),
)
const tableRows = computed(() =>
  rows.value.map((job) => {
    return { id: job.id, job }
  }),
)
const columns = computed<PrimaryTableCol[]>(() => {
  const selection: PrimaryTableCol = {
    checkProps: ({ row }) => {
      const job = rows.value.find((entry) => entry.id === row.id)
      return {
        title: job ? label('selectJob', { name: title(job) }) : undefined,
      }
    },
    colKey: 'row-select',
    type: 'multiple',
    width: 38,
  }
  return [
    selection,
    { colKey: 'task', title: label('task') },
    { colKey: 'printer', title: label('printer'), width: 138 },
    { align: 'center', colKey: 'pages', title: label('pages'), width: 48 },
    { align: 'center', colKey: 'copies', title: label('copies'), width: 48 },
    { colKey: 'progress', title: label('progress'), width: 68 },
    {
      colKey: 'created',
      sorter: true,
      title: label('created'),
      width: 144,
    },
    {
      colKey: 'updated',
      sorter: true,
      title: label('updated'),
      width: 144,
    },
    { colKey: 'duration', title: label('duration'), width: 76 },
    {
      colKey: 'state',
      sorter: true,
      title: label('state'),
      width: 118,
    },
    { colKey: 'operations', title: label('operations'), width: 130 },
  ]
})
const drawerTitle = computed(() => (detail.value ? title(detail.value) : ''))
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
const contextJob = computed(() =>
  jobs.value.find((job) => job.id === contextJobId.value),
)

const emptyTitle = computed(() => {
  if (jobsStatus.value === 'unavailable') {
    return trans('client.overview.jobsUnavailable')
  }
  return label(jobs.value.length ? 'noMatches' : 'empty')
})
const emptyDescription = computed(() => {
  if (jobsStatus.value === 'ready') {
    return label(jobs.value.length ? 'changeFilters' : 'emptyHint')
  }
  return undefined
})
let clockTimer: number | undefined

/** 读取任务页文案。 */
function label(key: string, values?: Record<string, string>): string {
  return trans(`client.jobs.${key}`, values)
}
/** 显示用户可理解的任务名称。 */
function title(job: DesktopJob): string {
  return job.name || label('unnamed', { id: job.id.slice(-8) })
}
/** 显示实际执行耗时，不把排队时间混入其中。 */
function duration(job: DesktopJob): string {
  const seconds = executionSeconds(
    job,
    isRunning(job) ? now.value : job.updatedAt,
  )
  if (seconds === undefined) {
    return '—'
  }
  return label('durationValue', {
    minutes: String(Math.floor(seconds / 60)),
    seconds: String(seconds % 60),
  })
}
/** 格式化提交时间。 */
function date(value: number): string {
  return new Date(value).toLocaleString()
}
/** 将顶部卡片的名称映射到统一的任务状态计数。 */
function metricCount(metric: Metric): number {
  if (metric === 'all') {
    return counts.value.all
  }
  return counts.value[metric]
}
/** 先排序完整筛选结果，再分页；相同值以提交时间稳定排序。 */
function compareJobs(left: DesktopJob, right: DesktopJob): number {
  const current = sort.value ?? defaultSort
  let difference = 0
  if (current.sortBy === 'state') {
    difference =
      jobOverviewStates.indexOf(jobOverviewState(left)) -
      jobOverviewStates.indexOf(jobOverviewState(right))
  } else if (current.sortBy === 'updated') {
    difference = left.updatedAt - right.updatedAt
  } else {
    difference = left.createdAt - right.createdAt
  }
  return (
    (current.descending ? -difference : difference) ||
    right.createdAt - left.createdAt ||
    left.id.localeCompare(right.id)
  )
}
/** 同步 TDesign 表头的排序选择。 */
function changeSort(value?: SortInfo | SortInfo[]): void {
  sort.value = (Array.isArray(value) ? value[0] : value) ?? { ...defaultSort }
}
/** 计算任务对应打印机的可见状态。 */
function device(job: DesktopJob): string {
  return printerState(
    printersByName.value.get(job.printerName),
    printersStatus.value === 'ready',
  )
}
/** 使用系统显示名称，同时保留队列名用于筛选。 */
function printerLabel(job: DesktopJob): string {
  return (
    printersByName.value.get(job.printerName)?.displayName || job.printerName
  )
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
/** 切换任务分类，清理精确状态过滤。 */
function changeTab(next: JobTab): void {
  tab.value = next
  statusFilter.value = 'all'
}
/** 应用状态时同步对应的任务分类。 */
function changeStateFilter(): void {
  tab.value =
    statusFilter.value === 'all' ? 'all' : stateTab[statusFilter.value]
}
/** 概览与状态筛选使用同一状态。 */
function selectMetric(metric: Metric): void {
  const state = metricState[metric]
  statusFilter.value = state ?? 'all'
  tab.value = state ? stateTab[state] : 'all'
}
/** 清空列表筛选条件。 */
function resetFilters(): void {
  changeTab('all')
  search.value = ''
  printerFilter.value = ''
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
/** 打开任务详情，不改变列表筛选。 */
function openDetails(job: DesktopJob, event?: MouseEvent): void {
  const trigger = event?.currentTarget
  detailTrigger =
    menuTrigger ?? (trigger instanceof HTMLElement ? trigger : undefined)
  closeMenu(false)
  detailId.value = job.id
}

/** 关闭详情并将焦点还给原操作入口。 */
function closeDetails(): void {
  detailId.value = ''
  const trigger = detailTrigger
  detailTrigger = undefined
  void nextTick(() => trigger?.focus())
}

/** 收起菜单；按 Escape 或执行操作时还原焦点。 */
function closeMenu(restoreFocus = false): void {
  if (restoreFocus) {
    menuTrigger?.focus()
  }
  contextJobId.value = ''
  menuTrigger = undefined
}

/** 将同一个弹层定位到操作按钮或右键坐标。 */
function openContextMenu(
  event: MouseEvent,
  job: DesktopJob,
  row = event.currentTarget,
): void {
  if (!(row instanceof HTMLElement)) {
    return
  }
  if (event.type === 'contextmenu') {
    event.preventDefault()
    event.stopPropagation()
  } else if (contextJobId.value === job.id) {
    closeMenu(true)
    return
  }
  const button = row.matches('button')
    ? row
    : row.querySelector<HTMLButtonElement>('[aria-controls="job-actions"]')
  const anchor = (button ?? row).getBoundingClientRect()
  const pointer =
    event.type === 'contextmenu' && Boolean(event.clientX || event.clientY)
  menuTrigger = button ?? undefined
  contextPlacement.value = pointer ? 'bottom-left' : 'bottom-right'
  contextPosition.value = {
    left: `${pointer ? event.clientX : anchor.right}px`,
    top: `${pointer ? event.clientY : anchor.bottom}px`,
  }
  contextJobId.value = job.id
  void nextTick(() => contextPopup.value?.update?.())
}

/** 在弹层内切换焦点，或从键盘关闭弹层。 */
function handleMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeMenu(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'End', 'Home'].includes(event.key)) {
    return
  }
  const buttons = Array.from(
    contextMenu.value?.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    ) ?? [],
  )
  const index = buttons.findIndex((button) => button === document.activeElement)
  if (!buttons.length) {
    return
  }
  const offset = event.key === 'ArrowDown' ? 1 : -1
  let next = (index + offset + buttons.length) % buttons.length
  if (event.key === 'Home') {
    next = 0
  }
  if (event.key === 'End') {
    next = buttons.length - 1
  }
  event.preventDefault()
  buttons[next]?.focus()
}

/** 为表格右键事件提供任务标识。 */
function rowAttributes({ row }: { row: TableRowData }) {
  return { 'data-job-id': String(row.id) }
}

/** 只处理任务数据行上的右键操作。 */
function handleTableContextMenu(event: MouseEvent): void {
  if (!(event.target instanceof Element)) {
    return
  }
  const row = event.target.closest<HTMLElement>('tr[data-job-id]')
  const job = rows.value.find((item) => item.id === row?.dataset.jobId)
  if (row && job) {
    openContextMenu(event, job, row)
  }
}

/** 将分段选择同步到任务分类。 */
function selectTab(value?: RadioValue): void {
  changeTab(tabs.find((item) => item === value) ?? tab.value)
}

/** 补充 TDesign 分段按钮的键盘切换。 */
function handleFilterKeydown(event: KeyboardEvent): void {
  if (!(event.target instanceof HTMLElement)) {
    return
  }
  const group = event.currentTarget
  if (!(group instanceof HTMLElement)) {
    return
  }
  const buttons = Array.from(group.querySelectorAll('label'))
  const index = buttons.indexOf(event.target.closest('label') ?? buttons[0])
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    buttons[index]?.click()
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const step = event.key === 'ArrowLeft' ? -1 : 1
    const next = buttons[(index + step + buttons.length) % buttons.length]
    next?.focus()
    next?.click()
  }
}

/** 在菜单、列表或抽屉内执行同一队列操作。 */
function handleAction(
  action: JobAction,
  job: DesktopJob,
  overrides?: JobOverrides,
  event?: MouseEvent,
): void {
  if (contextJobId.value) {
    const trigger = menuTrigger
    closeMenu(true)
    menuTrigger = trigger
  }
  if (!actionDisabled.value && canActOnJob(job, action)) {
    if (
      isResubmitAction(action) &&
      !overrides &&
      !canUseOriginalPrinter(job, action)
    ) {
      openDetails(job, event)
      if (printersStatus.value !== 'ready') {
        void run(() => refreshPrinters(true))
      }
      return
    }
    void run(() => actOnJobs(action, [job], overrides))
  }
  menuTrigger = undefined
}
/** 打开所选任务对应的设备或诊断日志。 */
async function navigate(target: 'logs' | 'printers'): Promise<void> {
  const printer = detail.value?.printerName
  detailId.value = ''
  if (target === 'printers') {
    selectedPrinter.value =
      printersStatus.value === 'ready' &&
      printer &&
      printersByName.value.has(printer)
        ? printer
        : ''
  }
  await run(() => dispatchMenuAction(target))
}

watch(
  () => props.mode,
  (mode) => {
    if (mode === 'history') {
      changeTab('done')
    } else if (mode === 'queue') {
      changeTab('active')
    } else {
      changeTab('all')
    }
  },
  { immediate: true },
)
watch([search, printerFilter, statusFilter, sort, tab], () => {
  page.value = 1
  selected.value = []
})
watch(pageCount, (count) => {
  page.value = Math.min(page.value, count)
})
watch(filtered, (entries) => {
  const ids = new Set(entries.map((job) => job.id))
  selected.value = selected.value.filter((id) => ids.has(String(id)))
})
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
watch(
  [contextMenu, contextJobId],
  ([menu]) => {
    menu?.querySelector('button')?.focus()
  },
  { flush: 'post' },
)
watch(rows, (visible) => {
  if (!visible.some((job) => job.id === contextJobId.value)) {
    closeMenu()
  }
})
onMounted(() => {
  void run(() => refreshPrinters())
  clockTimer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onBeforeUnmount(() => {
  if (clockTimer !== undefined) {
    window.clearInterval(clockTimer)
  }
})
</script>

<template>
  <div class="jobs-console min-w-0 text-ink">
    <div :inert="Boolean(detail)" class="grid min-w-0 gap-3">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="m-0 text-xl font-semibold">{{ label('center') }}</h1>
        <div class="flex items-center gap-2 text-xs text-ink-dim">
          <span>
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
          <t-button variant="outline" :loading="refreshing" @click="reload">
            {{ label(refreshing ? 'refreshing' : 'refresh') }}
          </t-button>
        </div>
      </header>

      <div class="jobs-console__metrics grid gap-2">
        <t-button
          v-for="metric in metrics"
          :key="metric"
          class="jobs-console__metric"
          variant="outline"
          :theme="metric === 'failed' && counts.failed ? 'danger' : 'default'"
          :aria-pressed="
            metric === 'all'
              ? tab === 'all' && statusFilter === 'all'
              : statusFilter === metric
          "
          @click="selectMetric(metric)"
        >
          <span class="text-xs">{{ label(`metrics.${metric}`) }}</span>
          <strong class="text-xl font-semibold tabular-nums">
            {{ jobsStatus === 'ready' ? metricCount(metric) : '—' }}
          </strong>
        </t-button>
      </div>

      <t-card
        v-if="jobsStatus === 'ready' && liveJobs.length"
        :title="label('executing')"
        aria-live="polite"
      >
        <div class="grid gap-2">
          <article v-for="job in liveJobs" :key="job.id" class="grid gap-1.5">
            <div class="flex items-center gap-2">
              <client-icon name="print" class="size-4 shrink-0 text-accent" />
              <strong class="min-w-0 flex-1 truncate" :title="title(job)">
                {{ title(job) }}
              </strong>
              <t-tag size="small" variant="light" :theme="jobStatusTheme(job)">
                {{ label(`overviewStatus.${jobOverviewState(job)}`) }}
              </t-tag>
              <t-button variant="text" @click="openDetails(job, $event)">
                {{ label('details') }}
              </t-button>
            </div>
            <span
              class="truncate text-xs text-ink-dim"
              :title="job.printerName"
            >
              {{ printerLabel(job) }} · {{ label(`device.${device(job)}`) }}
            </span>
            <job-progress :label="label('progress')" />
            <div class="flex justify-between gap-2 text-xs text-ink-muted">
              <span>{{ label('currentPageUnavailable') }}</span>
              <span>{{ label('remainingUnavailable') }}</span>
            </div>
          </article>
        </div>
      </t-card>

      <t-card class="jobs-console__list" :body-style="{ padding: '0' }">
        <div
          class="flex flex-wrap items-center gap-2 border-b border-edge px-3 py-2.5"
        >
          <t-radio-group
            :value="tab"
            :aria-label="label('filters')"
            role="radiogroup"
            allow-uncheck
            variant="primary-filled"
            @keydown="handleFilterKeydown"
            @change="selectTab"
          >
            <t-radio-button v-for="item in tabs" :key="item" :value="item">
              {{ label(`tabs.${item}`) }}
              <span class="ml-1 tabular-nums">
                {{ jobsStatus === 'ready' ? counts[item] : '—' }}
              </span>
            </t-radio-button>
          </t-radio-group>
          <t-input
            v-model="search"
            class="min-w-44 flex-1"
            type="search"
            :placeholder="label('search')"
            clearable
          >
            <template #prefix-icon>
              <client-icon name="search" class="size-3.5" />
            </template>
          </t-input>
          <t-select
            v-model="printerFilter"
            class="!w-36"
            :input-props="{ placeholder: label('allPrinters') }"
          >
            <t-option value="" :label="label('allPrinters')" />
            <t-option
              v-for="name in printerNames"
              :key="name"
              :value="name"
              :label="printersByName.get(name)?.displayName || name"
            />
          </t-select>
          <t-select
            v-model="statusFilter"
            data-job-state-filter
            class="!w-32"
            :aria-label="label('state')"
            :input-props="{ placeholder: label('allStates') }"
            @change="changeStateFilter"
          >
            <t-option value="all" :label="label('allStates')" />
            <t-option
              v-for="status in jobOverviewStates"
              :key="status"
              :value="status"
              :label="label(`overviewStatus.${status}`)"
            />
          </t-select>
        </div>

        <div
          v-if="selectedJobs.length && jobsStatus === 'ready'"
          class="flex flex-wrap items-center gap-2 border-b border-edge bg-accent-soft px-3 py-2 text-xs"
        >
          <strong>
            {{ label('selected', { count: String(selectedJobs.length) }) }}
          </strong>
          <t-button
            v-for="action in batchActions"
            :key="action"
            variant="text"
            :disabled="actionDisabled"
            @click="run(() => actOnJobs(action, selectedJobs))"
          >
            {{ label(`actions.${action}`) }}
          </t-button>
          <span v-if="!batchActions.length" class="text-ink-dim">
            {{ label('noCommonActions') }}
          </span>
          <t-button class="ml-auto" variant="text" @click="selected = []">
            {{ label('clearSelection') }}
          </t-button>
        </div>
        <t-alert
          v-if="jobsStatus === 'unavailable' && rows.length"
          theme="warning"
          :message="label('stale')"
        />

        <t-table
          v-model:selected-row-keys="selected"
          class="jobs-console__table"
          :data="tableRows"
          :columns="columns"
          :sort="sort"
          :row-attributes="rowAttributes"
          :loading="jobsStatus === 'loading'"
          :loading-props="{ text: trans('client.overview.jobsLoading') }"
          row-key="id"
          max-height="clamp(176px, calc(100dvh - 355px), 560px)"
          :aria-label="label('jobs')"
          hover
          @contextmenu="handleTableContextMenu"
          @sort-change="changeSort"
        >
          <template #empty>
            <t-empty
              v-if="jobsStatus !== 'loading'"
              class="jobs-console__empty"
              :type="jobsStatus === 'unavailable' ? 'network-error' : 'empty'"
              :title="emptyTitle"
              :description="emptyDescription"
            >
              <template
                v-if="jobsStatus === 'unavailable' || jobs.length"
                #action
              >
                <t-button
                  v-if="jobsStatus === 'unavailable'"
                  variant="outline"
                  :loading="refreshing"
                  @click="reload"
                >
                  {{ label('refresh') }}
                </t-button>
                <t-button v-else variant="outline" @click="resetFilters">
                  {{ label('resetFilters') }}
                </t-button>
              </template>
            </t-empty>
          </template>
          <template #task="{ row }">
            <t-button
              class="jobs-console__task"
              variant="text"
              theme="primary"
              :title="title(row.job)"
              data-search-kind="job"
              :data-search-value="row.id"
              @click="openDetails(row.job, $event)"
            >
              {{ title(row.job) }}
            </t-button>
            <small
              class="block truncate text-ink-muted"
              :title="row.job.error || row.job.source"
              :class="{ 'text-danger': Boolean(row.job.error) }"
            >
              {{ row.job.error || row.job.source }}
            </small>
          </template>
          <template #printer="{ row }">
            <span class="block truncate" :title="row.job.printerName">
              {{ printerLabel(row.job) }}
            </span>
            <small
              class="block truncate text-ink-muted"
              :class="{
                'text-danger': !['available', 'unverified'].includes(
                  device(row.job),
                ),
              }"
            >
              {{ label(`device.${device(row.job)}`) }}
            </small>
          </template>
          <template #pages="{ row }">
            <span class="tabular-nums">{{ row.job.pages ?? '—' }}</span>
          </template>
          <template #copies="{ row }">
            <span class="tabular-nums">{{ row.job.copies ?? '—' }}</span>
          </template>
          <template #progress="{ row }">
            <job-progress
              v-if="isRunning(row.job)"
              :label="label('progress')"
            />
            <span v-else class="text-ink-muted">—</span>
          </template>
          <template #created="{ row }">
            <span class="whitespace-nowrap tabular-nums">
              {{ date(row.job.createdAt) }}
            </span>
          </template>
          <template #updated="{ row }">
            <span class="whitespace-nowrap tabular-nums">
              {{ date(row.job.updatedAt) }}
            </span>
          </template>
          <template #duration="{ row }">
            <span class="whitespace-nowrap tabular-nums text-ink-dim">
              {{ duration(row.job) }}
            </span>
          </template>
          <template #state="{ row }">
            <t-tag
              size="small"
              variant="light"
              :theme="jobStatusTheme(row.job)"
            >
              {{ label(`overviewStatus.${jobOverviewState(row.job)}`) }}
            </t-tag>
            <small v-if="row.job.paused" class="block text-ink-muted">
              {{ label('status.paused') }}
            </small>
            <small v-if="row.job.cancelPending" class="block text-ink-muted">
              {{ label('status.cancelPending') }}
            </small>
          </template>
          <template #operations="{ row }">
            <div class="flex items-center whitespace-nowrap">
              <t-button
                v-if="canActOnJob(row.job, 'retry')"
                variant="text"
                theme="primary"
                :disabled="actionDisabled"
                @click="handleAction('retry', row.job, undefined, $event)"
              >
                {{
                  label(
                    canUseOriginalPrinter(row.job, 'retry')
                      ? 'actions.retry'
                      : 'choosePrinterAction',
                  )
                }}
              </t-button>
              <t-button
                shape="square"
                variant="text"
                :aria-label="label('operations')"
                :title="label('operations')"
                aria-controls="job-actions"
                :aria-expanded="contextJobId === row.id"
                @click="openContextMenu($event, row.job)"
              >
                ⋯
              </t-button>
            </div>
          </template>
        </t-table>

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
              :total="filtered.length"
              :page-size="pageSize"
              :show-page-size="false"
              :max-page-btn="5"
            />
          </div>
        </footer>
      </t-card>
    </div>

    <t-popup
      ref="contextPopup"
      :visible="Boolean(contextJob)"
      trigger="click"
      :placement="contextPlacement"
      :show-arrow="false"
      destroy-on-close
      :overlay-inner-style="{ padding: '4px' }"
      @visible-change="(visible: boolean) => !visible && closeMenu()"
    >
      <span
        aria-hidden="true"
        class="pointer-events-none fixed size-px"
        :style="contextPosition"
      ></span>
      <template #content>
        <div
          v-if="contextJob"
          id="job-actions"
          ref="contextMenu"
          class="grid min-w-40"
          role="group"
          :aria-label="label('operations')"
          @keydown="handleMenuKeydown"
        >
          <t-button
            variant="text"
            class="jobs-console__menu-item"
            @click="openDetails(contextJob)"
          >
            {{ label('details') }}
          </t-button>
          <template v-for="action in jobActions" :key="action">
            <t-button
              v-if="canActOnJob(contextJob, action)"
              variant="text"
              class="jobs-console__menu-item"
              :theme="action === 'remove' ? 'danger' : 'default'"
              :disabled="actionDisabled"
              @click="handleAction(action, contextJob)"
            >
              {{
                label(
                  canUseOriginalPrinter(contextJob, action)
                    ? `actions.${action}`
                    : 'choosePrinterAction',
                )
              }}
            </t-button>
          </template>
        </div>
      </template>
    </t-popup>

    <job-details-drawer
      :job="detail"
      :busy="jobsBusy"
      :duration="detail ? duration(detail) : '—'"
      :printers="printers"
      :printers-ready="printersStatus === 'ready'"
      :stale="jobsStatus !== 'ready'"
      :title="drawerTitle"
      @action="handleAction"
      @close="closeDetails"
      @navigate="navigate"
      @refresh-printers="run(() => refreshPrinters(true))"
    />
  </div>
</template>

<style scoped>
.jobs-console__menu-item.t-button {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
}
.jobs-console__metrics {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 112px), 1fr));
}
.jobs-console__metric {
  height: auto;
  min-height: 62px;
  justify-content: flex-start;
  padding: 6px 12px;
  text-align: left;
}
.jobs-console__metric :deep(.t-button__text) {
  display: grid;
}
.jobs-console__metric[aria-pressed='true'] {
  border-color: var(--td-brand-color);
  background: var(--td-brand-color-light);
}
.jobs-console__list {
  min-width: 0;
}
.jobs-console__table :deep(table) {
  min-width: 880px;
}
.jobs-console__table :deep(th),
.jobs-console__table :deep(td) {
  padding-inline: 8px;
}
.jobs-console__table :deep(.t-table__empty) {
  min-height: 0;
}
.jobs-console__empty {
  width: 100%;
  padding: 20px 12px;
}
.jobs-console__empty :deep(.t-empty__title) {
  color: var(--td-text-color-primary);
  font-weight: 600;
  margin-top: 8px;
}
.jobs-console__empty :deep(.t-empty__description) {
  margin-top: 8px;
}
.jobs-console__empty :deep(.t-empty__action) {
  margin-top: 12px;
}
.jobs-console__empty :deep(.t-empty__image) {
  color: var(--td-text-color-placeholder);
  font-size: 56px;
}
.jobs-console__task {
  display: flex;
  max-width: 100%;
  padding-inline: 0;
}
.jobs-console__task :deep(.t-button__text) {
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
