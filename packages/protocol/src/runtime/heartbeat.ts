import type { Timers } from './timers.ts'

/**
 * 心跳探测配置。
 */
export interface HeartbeatOptions {
  /** 探测间隔毫秒数。 */
  intervalMs: number
  /** 多久未收到对端任何帧判定超时，毫秒数。 */
  timeoutMs: number
}

/**
 * 服务端心跳：周期发送 ping；探测发出后 `timeoutMs` 内未收到对端任何帧则超时。
 * 收到的任何帧（pong、请求、事件）都会确认当前探测。
 */
export class HeartbeatMonitor {
  private alive = true
  private intervalHandle?: unknown
  private timeoutHandle?: unknown

  /**
   * 创建心跳监视器；创建后即开始计时。
   *
   * @param options - 间隔与超时配置。
   * @param timers - 计时实现。
   * @param hooks - 发送 ping 与超时回调。
   */
  constructor(
    private readonly options: HeartbeatOptions,
    private readonly timers: Timers,
    private readonly hooks: {
      /** 超时触发；监视器自动停止。 */
      onTimeout(): void
      /** 每次探测发送 ping。 */
      ping(): void
    },
  ) {
    this.scheduleInterval(
      Math.ceil(options.intervalMs * (0.5 + Math.random() / 2)),
    )
  }

  /**
   * 通知收到对端帧；确认当前心跳探测。
   */
  onFrame(): void {
    if (!this.alive) {
      return
    }
    if (this.timeoutHandle !== undefined) {
      this.timers.clearTimeout(this.timeoutHandle)
      this.timeoutHandle = undefined
    }
  }

  /**
   * 停止心跳；此后不再发送 ping 或触发超时。
   */
  stop(): void {
    this.alive = false
    if (this.intervalHandle !== undefined) {
      this.timers.clearTimeout(this.intervalHandle)
      this.intervalHandle = undefined
    }
    if (this.timeoutHandle !== undefined) {
      this.timers.clearTimeout(this.timeoutHandle)
      this.timeoutHandle = undefined
    }
  }

  private scheduleInterval(delay = this.options.intervalMs): void {
    this.intervalHandle = this.timers.setTimeout(() => {
      if (!this.alive) {
        return
      }
      if (this.timeoutHandle === undefined) {
        this.scheduleTimeout()
      }
      this.hooks.ping()
      if (this.alive) {
        this.scheduleInterval()
      }
    }, delay)
  }

  private scheduleTimeout(): void {
    if (this.timeoutHandle !== undefined) {
      this.timers.clearTimeout(this.timeoutHandle)
    }
    this.timeoutHandle = this.timers.setTimeout(() => {
      if (!this.alive) {
        return
      }
      this.stop()
      this.hooks.onTimeout()
    }, this.options.timeoutMs)
  }
}
