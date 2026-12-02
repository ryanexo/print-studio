/** 渲染进度：`completed` / `total` 为当前阶段的完成数与总数。 */
export interface RenderProgress {
  /** 当前阶段已完成的数量。 */
  completed: number
  /** 渲染阶段：`prepare` 准备、`resources` 资源收集、`render` 渲染、`serialize` 序列化。 */
  stage: 'prepare' | 'render' | 'resources' | 'serialize'
  /** 当前阶段的总量。 */
  total: number
}

/** 渲染前调用宿主提供的暂停等待回调（如调试单步暂停）。 */
export async function waitIfRenderPaused(
  wait?: () => Promise<void>,
): Promise<void> {
  await wait?.()
}

/** 让出主线程执行权（优先使用 `scheduler.yield`），并在前后检查取消信号。 */
export async function yieldRenderTask(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  const taskScheduler = (
    globalThis as typeof globalThis & {
      scheduler?: { yield: () => Promise<void> }
    }
  ).scheduler
  if (taskScheduler?.yield) {
    await taskScheduler.yield()
  } else {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  signal?.throwIfAborted()
}
