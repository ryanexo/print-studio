export interface RenderProgress {
  completed: number
  stage: 'prepare' | 'render' | 'resources' | 'serialize'
  total: number
}

export async function waitIfRenderPaused(
  wait?: () => Promise<void>,
): Promise<void> {
  await wait?.()
}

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
