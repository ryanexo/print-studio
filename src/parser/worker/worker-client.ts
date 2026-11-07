import type { Translations } from '@/locales/types'

import { DesignerException } from '@/core/errors'
import { DEFAULT_LOCALE, i18n, trans } from '@/locales/runtime'

import type {
  RenderWorkerOutput,
  RenderWorkerRequest,
  RenderWorkerResponse,
} from './worker-protocol'

import { restoreRenderError } from './worker-protocol'

export type RenderWorkerFactory = () => Worker

interface PendingTask {
  cleanup: () => void
  reject: (error: unknown) => void
  request: RenderWorkerRequest
  resolve: (output: RenderWorkerOutput) => void
  timeoutMs: number
  timer?: ReturnType<typeof setTimeout>
}

export class RenderWorkerClient {
  private activeId: number | undefined
  private nextId = 0
  private pending = new Map<number, PendingTask>()
  private worker: undefined | Worker

  constructor(
    private factory: RenderWorkerFactory = () =>
      new Worker(new URL('./render.worker.ts', import.meta.url), {
        type: 'module',
      }),
  ) {}

  dispose(): void {
    this.failAll(
      new DesignerException(trans('parser.worker.cancelled'), {
        code: 'render.cancelled',
      }),
    )
  }

  execute(
    task: RenderWorkerRequest['task'],
    timeoutMs: number,
    snapshot: <Value>(value: Value) => Value,
    signal?: AbortSignal,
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
          reject(signal?.reason)
          if (this.activeId !== id) {
            this.pending.delete(id)
          }
          signal?.removeEventListener('abort', abort)
        }
        this.pending.set(id, {
          cleanup: () => signal?.removeEventListener('abort', abort),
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
    worker.onmessage = (event: MessageEvent<RenderWorkerResponse>) => {
      if (this.worker !== worker) {
        return
      }
      const response = event.data
      const task = this.pending.get(response.id)
      if (!task) {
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
