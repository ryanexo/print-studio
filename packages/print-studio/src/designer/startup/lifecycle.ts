/** 启动阶段已分配资源的释放函数类型。 */
export type StartupDisposer = () => void

/** 资源取得后立即登记，按相反顺序释放；清理失败不能阻断后续释放。 */
export class StartupLifecycle {
  #disposed = false
  #disposers: StartupDisposer[] = []

  defer(dispose: StartupDisposer): void {
    if (this.#disposed) {
      dispose()
      return
    }

    this.#disposers.push(dispose)
  }

  dispose(): void {
    if (this.#disposed) {
      return
    }

    this.#disposed = true
    const failures: unknown[] = []
    for (const dispose of this.#disposers.splice(0).reverse()) {
      try {
        dispose()
      } catch (error) {
        failures.push(error)
      }
    }

    if (failures.length === 1) {
      throw failures[0]
    }
    if (failures.length > 1) {
      throw new AggregateError(failures, 'Application cleanup failed')
    }
  }

  rollback(error: unknown): never {
    try {
      this.dispose()
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Application startup and cleanup failed',
        { cause: cleanupError },
      )
    }

    throw error
  }
}
