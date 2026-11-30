import type { SortInfo } from 'tdesign-vue-next'
import type { Ref } from 'vue'

import { computed, ref, watch } from 'vue'

import type { DesktopJob, JobAction, PrinterInfo } from '../../../shared/contracts'

import {
  canActOnJob,
  isListedPrinter,
  isResubmitAction,
  jobCategory,
  jobOverviewState,
  jobOverviewStates,
} from '../../services/job-console'

/** 任务历史页的筛选状态；异常聚合失败与结果未知两类。 */
export const historyStates = [
  'all',
  'submitted',
  'failed',
  'canceled',
  'unknown',
  'issues',
] as const
/** 任务历史页的状态。 */
export type HistoryState = (typeof historyStates)[number]

/** 判断任务是否匹配历史页的筛选状态。 */
function isHistoryState(job: DesktopJob, state: HistoryState): boolean {
  if (state === 'all') {
    return true
  }
  if (state === 'issues') {
    return jobCategory(job) === 'issues'
  }
  return jobOverviewState(job) === state
}

/** 管理任务历史的筛选、排序、分页及跨页选择。 */
export function useHistoryList(
  jobs: Readonly<Ref<DesktopJob[]>>,
  printerLabel: (job: DesktopJob) => string,
  sourceLabel: (job: DesktopJob) => string,
) {
  const search = ref('')
  const printerFilter = ref('')
  const statusFilter = ref<HistoryState>('all')
  const defaultSort: SortInfo = { descending: true, sortBy: 'created' }
  const sort = ref<SortInfo | undefined>({ ...defaultSort })
  const selected = ref<string[]>([])
  const page = ref(1)
  const pageSize = 10

  const doneJobs = computed(() =>
    jobs.value.filter((job) => jobCategory(job) !== 'active'),
  )
  const printerNames = computed(() =>
    [...new Set(doneJobs.value.map((job) => job.printerName))].sort(),
  )
  const hasFilters = computed(
    () =>
      Boolean(search.value.trim()) ||
      statusFilter.value !== 'all' ||
      Boolean(printerFilter.value),
  )
  const filtered = computed(() => {
    const query = search.value.trim().toLocaleLowerCase()
    return doneJobs.value
      .filter((job) => {
        if (!isHistoryState(job, statusFilter.value)) {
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
            sourceLabel(job),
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
  const offPageSelectionCount = computed(() => {
    const currentIds = new Set(rows.value.map((job) => job.id))
    return selectedJobs.value.filter((job) => !currentIds.has(job.id)).length
  })

  /** 历史记录全部为终态；只有整批所选任务共同支持的操作可批量执行。 */
  const batchActions = computed<JobAction[]>(() => {
    if (!selectedJobs.value.length) {
      return []
    }
    return (['remove', 'reprint', 'retry'] as const).filter((action) =>
      selectedJobs.value.every((job) => canActOnJob(job, action)),
    )
  })

  /** 先排序完整筛选结果，再分页；相同值以提交时间稳定排序。 */
  function compareJobs(left: DesktopJob, right: DesktopJob): number {
    const current = sort.value ?? defaultSort
    let difference: number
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

  /** 清空列表筛选条件，保留结果范围。 */
  function resetFilters(): void {
    search.value = ''
    printerFilter.value = ''
    statusFilter.value = 'all'
  }

  watch([search, printerFilter, statusFilter, sort], () => {
    page.value = 1
  })
  watch(pageCount, (count) => {
    page.value = Math.min(page.value, count)
  })
  watch(filtered, (entries) => {
    const ids = new Set(entries.map((job) => job.id))
    selected.value = selected.value.filter((id) => ids.has(id))
  })

  return {
    batchActions,
    changeSort,
    doneJobs,
    filtered,
    hasFilters,
    offPageSelectionCount,
    page,
    pageCount,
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
    total: computed(() => filtered.value.length),
  }
}

/** 不带覆盖参数的重新提交仅允许使用当前已确认的原打印机。 */
export function canUseOriginalPrinter(
  job: DesktopJob,
  action: JobAction,
  printers: readonly PrinterInfo[],
  verified: boolean,
): boolean {
  return (
    !isResubmitAction(action) ||
    isListedPrinter(job.printerName, printers, verified)
  )
}
