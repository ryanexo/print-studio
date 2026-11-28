/**
 * 可注入的计时能力；运行时经此接口取时与定时，测试可提供虚拟时间。
 *
 * @example
 * ```ts
 * const timers: Timers = {
 *   now: () => virtualNow,
 *   setTimeout: (callback, ms) => scheduleVirtual(callback, ms),
 *   clearTimeout: (handle) => cancelVirtual(handle),
 * }
 * const client = new ProtocolClient({ open, timers })
 * ```
 */
export interface Timers {
  /**
   * 清理未触发的定时器。
   *
   * @param handle - `setTimeout` 返回的句柄。
   */
  clearTimeout(handle: unknown): void
  /**
   * 当前时刻毫秒数。
   */
  now(): number
  /**
   * 延迟执行回调。
   *
   * @param callback - 到期回调。
   * @param ms - 延迟毫秒数。
   * @returns 可传给 `clearTimeout` 的句柄。
   */
  setTimeout(callback: () => void, ms: number): unknown
}

/** 默认计时实现，基于全局定时器与系统时钟。 */
export const defaultTimers: Timers = {
  clearTimeout: (handle: unknown) => clearTimeout(handle as never),
  now: () => Date.now(),
  setTimeout: (callback: () => void, ms: number) =>
    setTimeout(callback, ms) as unknown,
}

/**
 * 可取消的单次定时器；到期执行回调，取消后不再执行。
 */
export class Cancellable {
  private handle: unknown

  /**
   * 创建并启动定时器。
   *
   * @param timers - 计时实现。
   * @param ms - 延迟毫秒数。
   * @param callback - 到期回调。
   */
  constructor(
    private readonly timers: Timers,
    ms: number,
    callback: () => void,
  ) {
    this.handle = timers.setTimeout(() => {
      this.handle = undefined
      callback()
    }, ms)
  }

  /**
   * 取消定时器；已触发或已取消时无操作。
   */
  cancel(): void {
    if (this.handle !== undefined) {
      this.timers.clearTimeout(this.handle)
      this.handle = undefined
    }
  }
}

/**
 * 连续延迟执行的退避序列；每次 `next()` 翻倍直至上限。
 */
export class BackoffSequence {
  private delay: number

  /**
   * 创建退避序列。
   *
   * @param initialMs - 初始延迟毫秒数。
   * @param maxMs - 延迟上限毫秒数；不得小于初始值。
   */
  constructor(
    private readonly initialMs: number,
    private readonly maxMs: number,
  ) {
    this.delay = initialMs
    if (maxMs < initialMs) {
      throw new RangeError('maxMs must not be below initialMs')
    }
  }

  /**
   * 记录一次失败并返回下次延迟毫秒数。
   *
   * @returns 下次延迟毫秒数。
   */
  next(): number {
    const current = this.delay
    this.delay = Math.min(this.maxMs, current * 2)
    return current
  }

  /**
   * 重置到初始延迟。
   */
  reset(): void {
    this.delay = this.initialMs
  }
}
