import { cloneDeep } from 'es-toolkit'
import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'
import type { RenderProgress } from '@/core/render/render-task'
import type { PrintDocument } from '@/core/types'
import type {
  HtmlParseOptions,
  PdfParseOptions,
  RenderExecutionOptions,
} from '@/parser'
import type { RenderExecution } from '@/parser/render-runtime'
import type { ParserRegistry } from '@/parser/types'

import { SilentException } from '@/components/error-fallback/exceptions/SilentException'
import { yieldRenderTask } from '@/core/render/render-task'
import { createRenderRuntime } from '@/parser'

import type { createConfigStore } from './config-store'

export function createRenderingStore(deps: {
  config: Pick<ReturnType<typeof createConfigStore>, 'data'>
  elements?: ElementRegistry
  parsers?: ParserRegistry
}) {
  return defineStore('editor-rendering', () => {
    const lastExecution = ref<null | RenderExecution>(null)
    const activeController = ref<AbortController | null>(null)
    const active = ref(false)
    const paused = ref(false)
    const pausable = ref(true)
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
      snapshot: cloneDeep,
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

    function cancel(): void {
      activeController.value?.abort(new SilentException('Render cancelled'))
      pausedResolve?.()
      pausedResolve = undefined
    }

    function pause(): void {
      if (activeController.value && pausable.value) {
        paused.value = true
      }
    }

    function resume(): void {
      paused.value = false
      pausedResolve?.()
      pausedResolve = undefined
    }

    watch(
      () => deps.config.data.rendering.worker,
      (enabled) => {
        if (!enabled) {
          runtime.dispose()
        }
      },
      { flush: 'sync' },
    )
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
      progress,
      resume,
      runExternal,
    }
  })()
}
