import type { PluginDisposer } from './types'

export class PluginScope {
  readonly controller = new AbortController()
  #disposers = new Set<PluginDisposer>()

  constructor(private readonly report: (error: unknown) => void) {}

  assertActive(): void {
    this.controller.signal.throwIfAborted()
  }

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
