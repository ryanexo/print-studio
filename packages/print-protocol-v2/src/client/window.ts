import type { Timers } from '../runtime/timers.js'

import { ProtocolError } from '../protocol/errors.js'
import { Cancellable } from '../runtime/timers.js'
import { DesktopClientError } from './errors.js'

interface Waiter {
  cleanup(): void
  reject(error: Error): void
  resolve(): void
  timer?: Cancellable
}

/**
 * 客户端发送窗口：并发上限 + 有界 FIFO 等待队列 + 排队超时。
 * 窗口外请求在本地排队，满载或超时立即本地失败，不消耗服务端资源；
 * `setMax` 支持负载反馈驱动的 AIMD 调整。
 */
export class SendWindow {
  /**
   * 当前上限。
   */
  get currentMax(): number {
    return this.max
  }
  /**
   * 持有中的名额数。
   */
  get inFlight(): number {
    return this.holders
  }
  /**
   * 排队等待数。
   */
  get waiting(): number {
    return this.queue.length
  }

  private holders = 0

  private max: number

  private readonly queue: Waiter[] = []

  /**
   * 创建发送窗口。
   *
   * @param options - 初始上限、队列容量、排队超时与计时实现。
   */
  constructor(
    private readonly options: {
      capacity: number
      max: number
      timeoutMs: number
      timers: Timers
    },
  ) {
    this.max = Math.max(1, Math.floor(options.max))
  }

  /**
   * 获取名额；窗口已满时排队。
   *
   * @returns 在名额可用时兑现；队列满或排队超时时拒绝（`CLIENT_OVERLOADED`）；关闭时拒绝（`CLOSED`）。
   */
  acquire(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted)
      return Promise.reject(new ProtocolError('REQUEST_CANCELLED'))
    if (this.holders < this.max) {
      this.holders += 1
      return Promise.resolve()
    }
    if (this.queue.length >= this.options.capacity) {
      return Promise.reject(
        new DesktopClientError(
          'CLIENT_OVERLOADED',
          `Local queue is full (${this.options.capacity})`,
        ),
      )
    }
    return new Promise<void>((resolve, reject) => {
      const cancel = () => {
        this.remove(waiter)
        waiter.timer?.cancel()
        waiter.cleanup()
        reject(new ProtocolError('REQUEST_CANCELLED'))
      }
      const waiter: Waiter = {
        cleanup: () => signal?.removeEventListener('abort', cancel),
        reject,
        resolve,
      }
      waiter.timer = new Cancellable(
        this.options.timers,
        this.options.timeoutMs,
        () => {
          this.remove(waiter)
          waiter.cleanup()
          reject(
            new DesktopClientError(
              'CLIENT_OVERLOADED',
              `Queued for more than ${this.options.timeoutMs}ms`,
            ),
          )
        },
      )
      this.queue.push(waiter)
      signal?.addEventListener('abort', cancel, { once: true })
    })
  }

  /**
   * 关闭窗口：拒绝全部等待者。
   */
  dispose(): void {
    const waiting = this.queue.splice(0)
    for (const waiter of waiting) {
      waiter.timer?.cancel()
      waiter.cleanup()
      waiter.reject(new DesktopClientError('CLOSED', 'Connection closed'))
    }
  }

  /**
   * 释放名额并唤醒下一个等待者。
   */
  release(): void {
    if (this.holders > 0) {
      this.holders -= 1
      this.pump()
    }
  }

  /** 重置到连接建立前的单请求窗口。 */
  reset(): void {
    this.max = 1
  }

  /**
   * 调整并发上限（AIMD）；降低时约束新授予，不回收已持有名额。
   *
   * @param next - 新上限；最小为 1。
   */
  setMax(next: number): void {
    this.max = Math.max(1, Math.floor(next))
    this.pump()
  }

  private pump(): void {
    while (this.queue.length > 0 && this.holders < this.max) {
      const waiter = this.queue.shift()
      if (!waiter) {
        break
      }
      waiter.timer?.cancel()
      waiter.cleanup()
      this.holders += 1
      waiter.resolve()
    }
  }

  private remove(waiter: Waiter): void {
    const index = this.queue.indexOf(waiter)
    if (index >= 0) {
      this.queue.splice(index, 1)
    }
  }
}
