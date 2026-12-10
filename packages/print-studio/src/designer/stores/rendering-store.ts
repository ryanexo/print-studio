import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { onScopeDispose, ref } from 'vue'

import type { ElementRegistry } from '../../core/element-registry'
import type { RenderProgress } from '../../core/render/render-task'
import type { PrintDocument } from '../../core/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '../../parser'
import type { RenderExecution } from '../../parser/render-runtime'
import type { ParserRegistry } from '../../parser/types'
import type { createConfigStore } from './config-store'

import { SilentException } from '../../components/error-fallback/exceptions/SilentException'
import { yieldRenderTask } from '../../core/render/render-task'
import { createRenderRuntime } from '../../parser'

/**
 * 渲染 store：HTML / PDF 渲染任务的执行、取消与暂停控制。
 *
 * 职责：
 * - `html(document, input, options, execution)` / `pdf(...)`：以文档与打印数据的快照执行渲染，
 *   返回 `{ output, warnings, execution }`，进度经 `progress` 暴露并透传 `onProgress` 回调；
 * - 任务互斥：已有任务运行时再次发起抛出 `InvalidStateError`；
 * - 取消：`cancel()` 中止当前任务；`execution.signal` 中止时任务一并取消；
 * - 暂停 / 恢复：`pause()` / `resume()` 让任务在阶段边界等待；内置渲染任务可暂停（`pausable`），
 *   外部任务经 `runExternal` 执行时不可暂停；
 * - `lastExecution`：最近一次任务的执行信息。
 *
 * 渲染配置来自 config store；store 销毁时取消任务并释放渲染运行时。
 * 经聚合入口装配依赖，通过 `store.rendering.*` 命名空间访问。
 *
 * @example
 * ```ts
 * const { output } = await store.rendering.html(store.document.data)
 * ```
 */
export function createRenderingStore(deps: {
  config: Pick<ReturnType<typeof createConfigStore>, 'data'>
  elements?: ElementRegistry
  parsers?: ParserRegistry
}) {
  return defineStore('editor-rendering', () => {
    /** 最近一次渲染任务的执行信息。 */
    const lastExecution = ref<null | RenderExecution>(null)
    const activeController = ref<AbortController | null>(null)
    /** 是否有渲染任务正在执行。 */
    const active = ref(false)
    /** 当前任务是否处于暂停等待。 */
    const paused = ref(false)
    /** 当前任务是否支持暂停。 */
    const pausable = ref(true)
    /** 当前任务的渲染进度。 */
    const progress = ref<RenderProgress>({
      completed: 0,
      stage: 'prepare',
      total: 1,
    })
    let pausedResolve: (() => void) | undefined
    const runtime = createRenderRuntime({
      config: () => deps.config.data.rendering,
      elements: deps.elements,
      parsers: deps.parsers,
    })

    async function html(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: HtmlParseOptions,
      execution?: RenderExecutionOptions,
    ) {
      const documentSnapshot = cloneDeep(document)
      const inputSnapshot = input === undefined ? undefined : cloneDeep(input)
      const result = await runTask(
        (taskExecution) =>
          runtime.html(documentSnapshot, inputSnapshot, options, {
            ...execution,
            ...taskExecution,
            onProgress: (value) => {
              updateProgress(value)
              execution?.onProgress?.(value)
            },
            waitIfPaused,
          }),
        execution,
      )
      lastExecution.value = result.execution
      return result
    }

    /** 按需准备浏览器页面，不干扰导出任务的进度状态。 */
    async function preview(
      document: PrintDocument,
      input?: Record<string, unknown>,
      execution?: RenderExecutionOptions,
    ) {
      return runtime.preview(
        cloneDeep(document),
        input === undefined ? undefined : cloneDeep(input),
        execution,
      )
    }

    async function pdf(
      document: PrintDocument,
      input?: Record<string, unknown>,
      options?: PdfParseOptions,
      execution?: RenderExecutionOptions,
    ) {
      const documentSnapshot = cloneDeep(document)
      const inputSnapshot = input === undefined ? undefined : cloneDeep(input)
      const result = await runTask(
        (taskExecution) =>
          runtime.pdf(documentSnapshot, inputSnapshot, options, {
            ...execution,
            ...taskExecution,
            onProgress: (value) => {
              updateProgress(value)
              execution?.onProgress?.(value)
            },
            waitIfPaused,
          }),
        execution,
      )
      lastExecution.value = result.execution
      return result
    }

    async function waitIfPaused(): Promise<void> {
      if (!paused.value) {
        return
      }
      await new Promise<void>((resolve) => {
        pausedResolve = resolve
      })
    }

    /**
     * 在渲染任务的取消信号保护下执行外部异步任务。
     *
     * 占用渲染任务槽（互斥）且不可暂停；任务通过 `signal` 感知取消。
     */
    function runExternal<Result>(
      task: (signal: AbortSignal) => Promise<Result>,
    ): Promise<Result> {
      return runTask(
        (execution) => {
          if (!execution.signal) {
            throw new Error('Missing render cancellation signal')
          }
          return task(execution.signal)
        },
        undefined,
        false,
      )
    }

    function updateProgress(value: RenderProgress): void {
      progress.value = value
    }

    async function runTask<Result>(
      task: (execution: RenderExecutionOptions) => Promise<Result>,
      execution?: RenderExecutionOptions,
      canPause = true,
    ): Promise<Result> {
      if (activeController.value) {
        throw new DOMException(
          'A render task is already running',
          'InvalidStateError',
        )
      }
      execution?.signal?.throwIfAborted()
      const controller = new AbortController()
      const abort = () => {
        controller.abort(execution?.signal?.reason)
        resume()
      }
      execution?.signal?.addEventListener('abort', abort, { once: true })
      activeController.value = controller
      active.value = true
      pausable.value = canPause
      paused.value = false
      progress.value = { completed: 0, stage: 'prepare', total: 1 }
      try {
        await yieldRenderTask(controller.signal)
        return await task({ signal: controller.signal })
      } finally {
        execution?.signal?.removeEventListener('abort', abort)
        activeController.value = null
        active.value = false
        pausable.value = true
        paused.value = false
        pausedResolve?.()
        pausedResolve = undefined
      }
    }

    /** 中止当前渲染任务；任务暂停等待时一并唤醒。 */
    function cancel(): void {
      activeController.value?.abort(new SilentException('Render cancelled'))
      pausedResolve?.()
      pausedResolve = undefined
    }

    /** 暂停当前可暂停的渲染任务，任务在下一阶段边界等待。 */
    function pause(): void {
      if (activeController.value && pausable.value) {
        paused.value = true
      }
    }

    /** 恢复暂停中的渲染任务。 */
    function resume(): void {
      paused.value = false
      pausedResolve?.()
      pausedResolve = undefined
    }

    onScopeDispose(() => {
      cancel()
      runtime.dispose()
    })

    return {
      active,
      cancel,
      html,
      lastExecution,
      pausable,
      pause,
      paused,
      pdf,
      preview,
      progress,
      resume,
      runExternal,
    }
  })()
}
