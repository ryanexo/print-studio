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

/** 同步输出继续复用分段实现，不改变打印或导出的调用方式。 */
export function drainRenderSteps<T>(steps: Generator<void, T>): T {
  let step = steps.next()
  while (!step.done) {
    step = steps.next()
  }
  return step.value
}

/** 普通渲染继续使用 yield；预览分页用低优先级任务，给输入和绘制留执行机会。 */
async function yieldPreviewStep(signal?: AbortSignal): Promise<void> {
  const scheduler = (
    globalThis as typeof globalThis & {
      scheduler?: {
        postTask?: (
          task: () => void,
          options: { priority: 'background'; signal?: AbortSignal },
        ) => Promise<void>
      }
    }
  ).scheduler
  const task = () => signal?.throwIfAborted()
  if (scheduler?.postTask) {
    await scheduler.postTask(task, { priority: 'background', signal })
  } else {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    task()
  }
}

/** 浏览器预览按时间预算让出主线程，并在分页检查点响应关闭。 */
export async function runRenderSteps<T>(
  steps: Generator<void, T>,
  signal?: AbortSignal,
): Promise<T> {
  let until = performance.now() + 8
  try {
    for (;;) {
      signal?.throwIfAborted()
      const step = steps.next()
      if (step.done) {
        return step.value
      }
      if (performance.now() >= until) {
        await yieldPreviewStep(signal)
        until = performance.now() + 8
      }
    }
  } finally {
    steps.return(undefined as T)
  }
}

/** 在浏览器有机会绘制预览壳后再运行同步任务；后台标签页不无限等待 RAF。 */
export function waitForPreviewPaint(
  target: Window,
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    let frame = target.requestAnimationFrame(() => {
      frame = target.requestAnimationFrame(finish)
    })
    const timer = target.setTimeout(finish, 100)
    function cleanup() {
      target.cancelAnimationFrame(frame)
      target.clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
    function finish() {
      cleanup()
      resolve()
    }
    function abort() {
      cleanup()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}
