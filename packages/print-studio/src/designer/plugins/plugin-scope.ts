import type { PluginDisposer } from './types'

/** 插件作用域：跟踪插件注册的清理函数，作用域结束时按注册逆序执行。 */
export class PluginScope {
  /** 作用域中止控制器；`signal` 供插件内的异步任务监听。 */
  readonly controller = new AbortController()
  #disposers = new Set<PluginDisposer>()

  constructor(private readonly report: (error: unknown) => void) {}

  /** 作用域已结束时抛出 AbortError。 */
  assertActive(): void {
    this.controller.signal.throwIfAborted()
  }

  /** 结束作用域：中止信号并按注册逆序执行清理函数，单个清理失败不影响其余。 */
  dispose(): void {
    this.controller.abort(
      new DOMException('Plugin scope has ended', 'AbortError'),
    )
    for (const dispose of [...this.#disposers].reverse()) {
      try {
        dispose()
      } catch (error) {
        this.report(error)
      }
    }
  }

  /** 登记清理函数并返回注销函数；作用域已结束时立即执行清理。 */
  track(dispose: PluginDisposer): PluginDisposer {
    if (this.controller.signal.aborted) {
      dispose()
      return () => {}
    }
    const release = () => {
      if (this.#disposers.delete(release)) {
        dispose()
      }
    }
    this.#disposers.add(release)
    return release
  }
}
