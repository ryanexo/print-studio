import { nextTick, shallowRef } from 'vue'

import type { DesktopJob } from '../../../shared/contracts'

import { jobTitle, label } from './job-labels'

/** 记录预览选择、延迟加载入口及关闭后需要恢复的焦点。 */
export function useJobArtifactPreview(options: {
  focusFallback: () => HTMLElement | null | undefined
  loadJobArtifact: (jobId: string, attemptId: string) => Promise<null | string>
  loadJobPreview: (jobId: string) => Promise<null | string>
}) {
  const preview = shallowRef<{
    key: string
    load: () => Promise<null | string>
    title: string
    trigger: HTMLElement | undefined
  }>()

  /** 按需打开任务最近一次保存的产物。 */
  function requestPreview(job: DesktopJob, trigger?: EventTarget | null): void {
    preview.value = {
      key: job.id,
      load: () => options.loadJobPreview(job.id),
      title: label('previewTitle', { name: jobTitle(job) }),
      trigger: trigger instanceof HTMLElement ? trigger : undefined,
    }
  }

  /** 按需打开明确指定的一次执行尝试的产物。 */
  function previewAttemptArtifact(
    job: DesktopJob,
    attempt: { attemptNumber: number; id: string },
    trigger?: EventTarget | null,
  ): void {
    preview.value = {
      key: `${job.id}-${attempt.id}`,
      load: () => options.loadJobArtifact(job.id, attempt.id),
      title: label('previewAttemptTitle', {
        attempt: String(attempt.attemptNumber),
        name: jobTitle(job),
      }),
      trigger: trigger instanceof HTMLElement ? trigger : undefined,
    }
  }

  /** 关闭预览；触发控件已移除时回到所属视图的可用入口。 */
  async function closePreview(): Promise<void> {
    const trigger = preview.value?.trigger
    preview.value = undefined
    await nextTick()
    if (preview.value) {
      return
    }
    if (trigger?.isConnected && !trigger.matches(':disabled')) {
      trigger.focus()
    } else {
      options.focusFallback()?.focus()
    }
  }

  return { closePreview, preview, previewAttemptArtifact, requestPreview }
}
