import type { Translations } from '../../locales/types'
import type { RenderExecutionOptions } from '../render-runtime'
import type {
  RenderWorkerCheckpoint,
  RenderWorkerOutput,
  RenderWorkerRequest,
  RenderWorkerResponse,
} from './worker-protocol'

import { DesignerException } from '../../core/errors'
import { DEFAULT_LOCALE, i18n, trans } from '../../locales/runtime'
import workerUrl from './render.worker.ts?worker&url'
import { restoreRenderError } from './worker-protocol'

/** 渲染 worker 工厂：创建一个新的 Worker 实例，便于宿主或测试替换创建方式。 */
export type RenderWorkerFactory = () => Worker

/** 排队中的渲染任务：请求内容、完成回调和超时计时器。 */
interface PendingTask {
  cleanup: () => void
  execution?: RenderExecutionOptions
  reject: (error: unknown) => void
  request: RenderWorkerRequest
  resolve: (output: RenderWorkerOutput) => void
  timeoutMs: number
  timer?: ReturnType<typeof setTimeout>
}

/**
 * 渲染 worker 客户端：串行分发渲染任务到 Web Worker。
 *
 * 单个 worker 一次只执行一个任务；worker 在检查点暂停时上报进度并等待主线程
 * 续跑指令。超时、worker 出错、消息失败或外部取消都会终止当前 worker 并拒绝
 * 所有未完成任务；后续任务自动重建 worker 继续。
 *
 * @example
 * ```ts
 * const client = new RenderWorkerClient()
 * try {
 *   const output = await client.execute(task, config.workerTimeoutMs, structuredClone)
 * } finally {
 *   client.dispose()
 * }
 * ```
 */
export class RenderWorkerClient {
  private activeId: number | undefined
  private nextId = 0
  private pending = new Map<number, PendingTask>()
  private worker: undefined | Worker

  constructor(
    private factory: RenderWorkerFactory = () =>
      new Worker(workerUrl, {
        type: 'module',
      }),
  ) {}

  /** 终止当前 worker 并以取消异常（code `render.cancelled`）拒绝所有未完成任务。 */
  dispose(): void {
    this.failAll(
      new DesignerException(trans('parser.worker.cancelled'), {
        code: 'render.cancelled',
      }),
    )
  }

  /**
   * 提交渲染任务：请求经 `snapshot` 深拷贝后进入队列，返回在 worker 完成时兑现。
   *
   * 任务串行执行；`signal` 中止时终止 worker（若正在执行本任务）并以中止原因拒绝。
   *
   * @param task - 渲染任务内容（文档、打印数据、任务类型与解析选项）。
   * @param timeoutMs - 单阶段等待上限（毫秒）；超时以领域异常（code `render.worker-timeout`）拒绝全部任务。
   * @param snapshot - 请求入队前的深拷贝钩子。
   * @param signal - 外部取消信号。
   * @param execution - 渲染执行选项，用于向调用方转发进度与暂停等待。
   * @throws DesignerException worker 创建失败、超时或消息失败时抛出。
   */
  execute(
    task: RenderWorkerRequest['task'],
    timeoutMs: number,
    snapshot: <Value>(value: Value) => Value,
    signal?: AbortSignal,
    execution?: RenderExecutionOptions,
  ): Promise<RenderWorkerOutput> {
    return new Promise((resolve, reject) => {
      try {
        signal?.throwIfAborted()
        this.getWorker()
        const id = ++this.nextId
        const name = i18n.global.locale.value
        const request: RenderWorkerRequest = snapshot({
          id,
          locale: {
            fallback: DEFAULT_LOCALE,
            fallbackMessages: i18n.global.getLocaleMessage(
              DEFAULT_LOCALE,
            ) as Translations,
            messages: i18n.global.getLocaleMessage(name) as Translations,
            name,
          },
          task,
        })
        const abort = () => {
          const active = this.activeId === id
          clearTimeout(this.pending.get(id)?.timer)
          reject(signal?.reason)
          this.pending.delete(id)
          signal?.removeEventListener('abort', abort)
          if (active) {
            this.worker?.terminate()
            this.worker = undefined
            this.activeId = undefined
            if (this.pending.size > 0) {
              this.getWorker()
              this.dispatch()
            }
          }
        }
        this.pending.set(id, {
          cleanup: () => signal?.removeEventListener('abort', abort),
          execution,
          reject,
          request,
          resolve,
          timeoutMs,
        })
        signal?.addEventListener('abort', abort, { once: true })
        this.dispatch()
      } catch (error) {
        reject(error)
      }
    })
  }

  /** 处理检查点响应：等待暂停解除后向 worker 发送续跑指令并重启超时计时。 */
  private async continueTask(
    worker: Worker,
    response: RenderWorkerCheckpoint,
    task: PendingTask,
  ): Promise<void> {
    try {
      await task.execution?.waitIfPaused?.()
      if (this.worker === worker && this.pending.get(response.id) === task) {
        task.timer = setTimeout(() => {
          this.failAll(
            new DesignerException(trans('parser.worker.timeout'), {
              code: 'render.worker-timeout',
            }),
          )
        }, task.timeoutMs)
        worker.postMessage({ id: response.id, resume: response.checkpoint })
      }
    } catch (error) {
      this.failAll(error)
    }
  }

  /** 从队列取出下一个任务发送到 worker；同一时刻只派发一个任务。 */
  private dispatch(): void {
    if (this.activeId !== undefined || !this.worker) {
      return
    }
    const next = this.pending.entries().next()
    if (next.done) {
      return
    }
    const [id, task] = next.value
    this.activeId = id
    task.timer = setTimeout(() => {
      this.failAll(
        new DesignerException(trans('parser.worker.timeout'), {
          code: 'render.worker-timeout',
        }),
      )
    }, task.timeoutMs)
    try {
      this.worker.postMessage(task.request)
    } catch (error) {
      clearTimeout(task.timer)
      task.cleanup()
      this.pending.delete(id)
      this.activeId = undefined
      task.reject(error)
      this.dispatch()
    }
  }

  /** 终止当前 worker 并以给定错误拒绝全部未完成任务。 */
  private failAll(error: unknown): void {
    this.worker?.terminate()
    this.worker = undefined
    this.activeId = undefined
    for (const task of this.pending.values()) {
      clearTimeout(task.timer)
      task.cleanup()
      task.reject(error)
    }
    this.pending.clear()
  }

  /** 惰性创建 worker 并挂接消息、错误与消息失败处理；复用已存在的实例。 */
  private getWorker(): Worker {
    if (this.worker) {
      return this.worker
    }
    let worker: Worker
    try {
      worker = this.factory()
    } catch (error) {
      throw new DesignerException(trans('parser.worker.failed'), {
        cause: error,
        code: 'render.worker-start-failed',
      })
    }
    worker.onmessage = (
      event: MessageEvent<RenderWorkerCheckpoint | RenderWorkerResponse>,
    ) => {
      if (this.worker !== worker) {
        return
      }
      const response = event.data
      const task = this.pending.get(response.id)
      if (!task) {
        return
      }
      if ('checkpoint' in response) {
        clearTimeout(task.timer)
        if (response.progress) {
          task.execution?.onProgress?.(response.progress)
        }
        void this.continueTask(worker, response, task)
        return
      }
      clearTimeout(task.timer)
      task.cleanup()
      this.pending.delete(response.id)
      this.activeId = undefined
      if (response.ok) {
        task.resolve(response.output)
      } else {
        task.reject(restoreRenderError(response.error))
      }
      this.dispatch()
    }
    worker.onerror = (event) => {
      if (this.worker !== worker) {
        return
      }
      event.preventDefault()
      this.failAll(
        new DesignerException(trans('parser.worker.failed'), {
          code: 'render.worker-failed',
          detail: event.message || trans('parser.worker.failed'),
        }),
      )
    }
    worker.onmessageerror = () => {
      if (this.worker !== worker) {
        return
      }
      this.failAll(
        new DesignerException(trans('parser.worker.messageFailed'), {
          code: 'render.worker-message-failed',
        }),
      )
    }
    this.worker = worker
    return worker
  }
}
