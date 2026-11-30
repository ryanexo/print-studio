import type { Timers } from './timers'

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
  private deadlineTimer?: unknown
  private monitoring = true
  private probeTimer?: unknown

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
    this.scheduleProbe(
      Math.ceil(options.intervalMs * (0.5 + Math.random() / 2)),
    )
  }

  /**
   * 通知收到对端帧；确认当前心跳探测。
   */
  onFrame(): void {
    if (!this.monitoring) {
      return
    }
    if (this.deadlineTimer !== undefined) {
      this.timers.clearTimeout(this.deadlineTimer)
      this.deadlineTimer = undefined
    }
  }

  /**
   * 停止心跳；此后不再发送 ping 或触发超时。
   */
  stop(): void {
    this.monitoring = false
    if (this.probeTimer !== undefined) {
      this.timers.clearTimeout(this.probeTimer)
      this.probeTimer = undefined
    }
    if (this.deadlineTimer !== undefined) {
      this.timers.clearTimeout(this.deadlineTimer)
      this.deadlineTimer = undefined
    }
  }

  private scheduleDeadline(): void {
    if (this.deadlineTimer !== undefined) {
      this.timers.clearTimeout(this.deadlineTimer)
    }
    this.deadlineTimer = this.timers.setTimeout(() => {
      if (!this.monitoring) {
        return
      }
      this.stop()
      this.hooks.onTimeout()
    }, this.options.timeoutMs)
  }

  private scheduleProbe(delay = this.options.intervalMs): void {
    this.probeTimer = this.timers.setTimeout(() => {
      if (!this.monitoring) {
        return
      }
      if (this.deadlineTimer === undefined) {
        this.scheduleDeadline()
      }
      this.hooks.ping()
      if (this.monitoring) {
        this.scheduleProbe()
      }
    }, delay)
  }
}
