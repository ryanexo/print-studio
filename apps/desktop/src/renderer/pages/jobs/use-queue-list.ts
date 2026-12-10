import type { Ref } from 'vue'

import { computed, ref, watch } from 'vue'

import type { DesktopJob, JobAction } from '../../../shared/contracts'

import { canActOnJob, isRunning } from '../../services/job-console'

/** 进行中任务页展示的互斥状态。 */
export const queueStates = ['waiting', 'running', 'paused'] as const
/** 进行中任务页的状态。 */
export type QueueState = (typeof queueStates)[number]

/** 判断任务是否仍在等待执行（含已暂停）。 */
function isQueueState(job: DesktopJob, state: QueueState): boolean {
  if (state === 'running') {
    return isRunning(job)
  }
  if (state === 'paused') {
    return job.status === 'queued' && Boolean(job.paused)
  }
  return job.status === 'queued' && !job.paused
}

/** 管理进行中任务的顺序、筛选、搜索及批量选择。 */
export function useQueueList(
  jobs: Readonly<Ref<DesktopJob[]>>,
  printerLabel: (job: DesktopJob) => string,
  sourceLabel: (job: DesktopJob) => string,
) {
  const search = ref('')
  const stateFilter = ref<'all' | QueueState>('all')
  const selected = ref<string[]>([])
  const page = ref(1)
  const pageSize = 20

  const activeJobs = computed(() => jobs.value.filter(isQueueJob))
  /** 按队列位置升序展示；缺失位置的任务保持在队尾。 */
  const ordered = computed(() =>
    [...activeJobs.value].sort(
      (first, second) =>
        (first.queuePosition ?? Number.MAX_SAFE_INTEGER) -
          (second.queuePosition ?? Number.MAX_SAFE_INTEGER) ||
        first.createdAt - second.createdAt ||
        first.id.localeCompare(second.id),
    ),
  )
  const maxPosition = computed(() => {
    let max = 0
    for (const job of activeJobs.value) {
      if ((job.queuePosition ?? 0) > max) {
        max = job.queuePosition ?? 0
      }
    }
    return max
  })
  const counts = computed(() => {
    const result: Record<'all' | QueueState, number> = {
      all: activeJobs.value.length,
      paused: 0,
      running: 0,
      waiting: 0,
    }
    for (const job of activeJobs.value) {
      if (isRunning(job)) {
        result.running++
      } else if (job.paused) {
        result.paused++
      } else {
        result.waiting++
      }
    }
    return result
  })
  const filtered = computed(() => {
    const query = search.value.trim().toLocaleLowerCase()
    return ordered.value.filter((job) => {
      if (
        stateFilter.value !== 'all' &&
        !isQueueState(job, stateFilter.value)
      ) {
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
  })
  const total = computed(() => filtered.value.length)
  const pageCount = computed(() =>
    Math.max(1, Math.ceil(total.value / pageSize)),
  )
  const rows = computed(() =>
    filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize),
  )
  const selectedJobs = computed(() =>
    filtered.value.filter((job) => selected.value.includes(job.id)),
  )

  const offPageSelectionCount = computed(() => {
    const visible = new Set(rows.value.map(({ id }) => id))
    return selectedJobs.value.filter(({ id }) => !visible.has(id)).length
  })

  /** 只对整批所选任务都允许的状态操作开放批量入口。 */
  const batchActions = computed<JobAction[]>(() => {
    if (!selectedJobs.value.length) {
      return []
    }
    return (['pause', 'resume', 'cancel'] as const).filter((action) =>
      selectedJobs.value.every((job) => canActOnJob(job, action)),
    )
  })

  /** 队列首位不能上移，末位不能下移；仅等待中的任务参与排序。 */
  function canMove(job: DesktopJob, target: 'down' | 'up'): boolean {
    if (job.status !== 'queued') {
      return false
    }
    if (target === 'up') {
      return (job.queuePosition ?? 1) > 1
    }
    return (job.queuePosition ?? maxPosition.value) < maxPosition.value
  }

  watch([search, stateFilter], () => {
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
    canMove,
    counts,
    filtered,
    maxPosition,
    offPageSelectionCount,
    ordered,
    page,
    pageSize,
    rows,
    search,
    selected,
    selectedJobs,
    stateFilter,
    total,
  }
}

/** 判断任务是否属于进行中页面管理的范围。 */
function isQueueJob(job: DesktopJob): boolean {
  return (
    job.status === 'queued' ||
    job.status === 'rendering' ||
    job.status === 'previewing' ||
    job.status === 'submitting'
  )
}
