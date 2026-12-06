import type { StartupStage } from './designer/types'

import logoUrl from './assets/logo.png?url&no-inline'
import { createStartupLoading } from './designer/components/startup/startup-loading'
import { waitForLoadingPaint } from './designer/components/startup/startup-loading-motion'
import {
  dismissFailedStartup,
  retainFailedStartup,
} from './designer/startup/mount-container'
import { app, startup } from './locales/translations/zh-CN/app.json'

const starting = new WeakSet<HTMLElement>()

/** 轻量启动壳的生命周期配置。 */
export interface StartupShellOptions {
  /** 加载界面的类名前缀，默认使用设计器前缀。 */
  classPrefix?: string
  /** 是否使用独立设计器的全屏布局。 */
  fullscreen?: boolean
  /** 启动失败时执行的重试动作，默认重新加载当前页面。 */
  onRetry?: () => Promise<void> | void
  /** 自定义重试操作失败时的上报回调。 */
  onRetryError?: (error: unknown) => Promise<void> | void
  /** 是否显示启动界面，默认显示。 */
  showLoading?: boolean
  /** 中止等待并移除加载界面；已开始的任务应自行响应同一个信号。 */
  signal?: AbortSignal
}

/**
 * 先绘制启动壳，再运行宿主提供的异步加载任务。
 *
 * @param container - 具有明确高度的挂载容器。
 * @param start - 加载并启动应用的任务，可更新实际启动阶段。
 * @param options - 失败重试、显示与取消选项。
 * @returns 启动任务的结果；失败时保留重试界面并原样拒绝。
 * @example
 * ```ts
 * await startWithLoading(container, async () => {
 *   const app = await import('./app')
 *   return app.start()
 * })
 * ```
 */
export async function startWithLoading<Result>(
  container: HTMLElement,
  start: (showStage: (stage: StartupStage) => void) => Promise<Result>,
  options: StartupShellOptions = {},
): Promise<Result> {
  const signal = options.signal ?? new AbortController().signal
  signal.throwIfAborted()
  if (starting.has(container)) {
    throw new Error('A startup task is already running in this container')
  }

  starting.add(container)
  let loading: ReturnType<typeof createStartupLoading> | undefined
  let rejectOnAbort: (reason: unknown) => void = () => {}
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectOnAbort = reject
  })
  signal.addEventListener('abort', abort, { once: true })

  async function run(): Promise<Result> {
    if (loading) {
      await waitForLoadingPaint(signal)
    }
    signal.throwIfAborted()
    const result = await start((stage) => loading?.showStage(stage))
    signal.throwIfAborted()
    await loading?.dismiss()
    return result
  }

  function abort(): void {
    rejectOnAbort(signal.reason)
  }

  try {
    dismissFailedStartup(container)
    if (options.showLoading !== false) {
      loading = createStartupLoading(container, {
        ...options,
        logoUrl,
        onRetry: options.onRetry ?? reload,
        translate(key) {
          return key === 'reload' ? app.reloadButton : startup[key]
        },
      })
    }
    const result = await Promise.race([run(), aborted])
    signal.throwIfAborted()
    loading?.dispose()
    return result
  } catch (error) {
    if (signal.aborted) {
      loading?.dispose()
      throw signal.reason
    }
    if (loading) {
      keepFailure(container, loading, signal)
    }
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
    starting.delete(container)
  }

  function reload(): void {
    container.ownerDocument.defaultView?.location.reload()
  }
}

function keepFailure(
  container: HTMLElement,
  loading: ReturnType<typeof createStartupLoading>,
  signal: AbortSignal,
): void {
  loading.fail()
  const clearFailure = retainFailedStartup(container, dispose)
  signal.addEventListener('abort', dispose, { once: true })

  function dispose(): void {
    signal.removeEventListener('abort', dispose)
    clearFailure()
    loading.dispose()
  }
}
