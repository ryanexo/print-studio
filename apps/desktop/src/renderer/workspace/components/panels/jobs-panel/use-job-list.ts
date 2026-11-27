import type { SortInfo } from 'tdesign-vue-next'
import type { Ref } from 'vue'

import { computed, ref, watch } from 'vue'

import type { JobOverviewState, JobTab } from '@/renderer/workspace/job-console'
import type { DesktopJob } from '@/shared/contracts'

import {
  jobCategory,
  jobOverviewState,
  jobOverviewStates,
} from '@/renderer/workspace/job-console'

/** 任务面板路由对应的初始分类。 */
export type JobPanelMode = 'history' | 'jobs' | 'queue'

/** 任务概览展示的指标。 */
export const metrics = [
  'all',
  'running',
  'waiting',
  'submitted',
  'failed',
] as const
export type Metric = (typeof metrics)[number]
const metricState: Record<Metric, JobOverviewState | undefined> = {
  all: undefined,
  failed: 'failed',
  running: 'running',
  submitted: 'submitted',
  waiting: 'waiting',
}

/** 管理同一任务列表的筛选、排序、分页及跨页选择。 */
export function useJobList(
  jobs: Readonly<Ref<DesktopJob[]>>,
  mode: () => JobPanelMode,
  printerLabel: (job: DesktopJob) => string,
  sourceLabel: (job: DesktopJob) => string,
) {
  const search = ref('')
  const printerFilter = ref('')
  const defaultSort: SortInfo = { descending: true, sortBy: 'created' }
  const sort = ref<SortInfo | undefined>({ ...defaultSort })
  const statusFilter = ref<'all' | JobOverviewState>('all')
  const tab = ref<JobTab>('all')
  const selected = ref<(number | string)[]>([])
  const page = ref(1)
  const pageSize = 10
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
  /** 只更新任务分类。 */
  function changeTab(next: JobTab): void {
    tab.value = next
  }
  /** 只更新精确状态。 */
  function changeStateFilter(state: typeof statusFilter.value): void {
    statusFilter.value = state
  }
  /** 概览是跨分类的状态快捷入口，保留搜索和打印机条件。 */
  function selectMetric(metric: Metric): void {
    changeTab('all')
    changeStateFilter(metricState[metric] ?? 'all')
  }
  /** 清空列表筛选条件。 */
  function resetFilters(): void {
    changeTab('all')
    changeStateFilter('all')
    search.value = ''
    printerFilter.value = ''
  }
  watch(
    mode,
    (mode) => {
      changeStateFilter('all')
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
  })
  watch(pageCount, (count) => {
    page.value = Math.min(page.value, count)
  })
  watch(filtered, (entries) => {
    const ids = new Set(entries.map((job) => job.id))
    selected.value = selected.value.filter((id) => ids.has(String(id)))
  })

  return {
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
    total: computed(() => filtered.value.length),
  }
}
