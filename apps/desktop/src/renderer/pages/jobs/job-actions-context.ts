import type { InjectionKey, Ref } from 'vue'

import { inject, provide } from 'vue'

import type {
  DesktopJob,
  JobAction,
  JobOverrides,
  JobReorderTarget,
} from '../../../shared/contracts'

/** 任务面板后代可用的只读操作状态和单任务入口。 */
interface JobActionsContext {
  actionDisabled: Readonly<Ref<boolean>>
  actionLabel: (job: DesktopJob, action: JobAction) => string
  openDetails: (job: DesktopJob, trigger?: EventTarget | null) => void
  requestAction: (
    action: JobAction,
    job: DesktopJob,
    overrides?: JobOverrides,
    trigger?: EventTarget | null,
  ) => void
  /** 打开编辑弹层调整等待中任务的打印参数。 */
  requestEdit: (job: DesktopJob, trigger?: EventTarget | null) => void
  /** 打开渲染产物预览弹层。 */
  requestPreview: (job: DesktopJob, trigger?: EventTarget | null) => void
  /** 调整等待中任务在队列中的位置。 */
  requestReorder: (job: DesktopJob, target: JobReorderTarget) => void
}

const jobActionsKey: InjectionKey<JobActionsContext> = Symbol('job-actions')

/** 为当前任务面板提供单任务操作。 */
export function provideJobActions(actions: JobActionsContext): void {
  provide(jobActionsKey, actions)
}

/** 读取当前任务面板提供的操作入口。 */
export function useJobActions(): JobActionsContext {
  const actions = inject(jobActionsKey)
  if (!actions) {
    throw new Error('Job actions require a jobs panel provider')
  }
  return actions
}
