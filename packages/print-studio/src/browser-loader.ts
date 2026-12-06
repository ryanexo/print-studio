import type { MountDesignerOptions, MountedDesigner } from './designer/types'

import { reserveDesignerContainer } from './designer/startup/mount-container'
import { startWithLoading } from './startup'

/** 浏览器渐进式挂载选项。 */
export interface BrowserMountDesignerOptions extends MountDesignerOptions {
  /** 就绪前中止挂载；就绪后请调用挂载句柄的 `unmount()`。 */
  signal?: AbortSignal
}

/**
 * 绘制轻量加载界面，再下载运行时并挂载设计器。
 *
 * @param container - 具有明确高度的挂载容器。
 * @param options - 设计器创建与挂载选项。
 * @returns 就绪后的设计器句柄，可调用 `unmount()` 释放视图。
 * @example
 * ```ts
 * const mounted = await mountDesigner(container)
 * mounted.unmount()
 * ```
 */
export async function mountDesigner(
  container: HTMLElement,
  options: BrowserMountDesignerOptions = {},
): Promise<MountedDesigner> {
  const { signal: externalSignal, ...mountOptions } = options
  const lifetime = new AbortController()
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, lifetime.signal])
    : lifetime.signal
  signal.throwIfAborted()
  const releaseContainer = reserveDesignerContainer(container)
  let mounted: MountedDesigner | undefined
  let observer: MutationObserver | undefined
  let ready = false
  try {
    checkContainer()
    observer = observeContainer(container, abortIfDetached)
    signal.addEventListener('abort', unmount, { once: true })
    return await startWithLoading(
      container,
      async (showStage) => {
        const { attachDesigner } = await import('./index')
        checkContainer()
        releaseContainer()
        mounted = attachDesigner(container, {
          ...mountOptions,
          startup: {
            onStageChange(stage) {
              checkContainer()
              options.startup?.onStageChange?.(stage)
              checkContainer()
              showStage(stage)
            },
            showLoading: false,
          },
        })
        if (signal.aborted) {
          mounted.unmount()
        }
        await mounted.ready
        ready = true
        checkContainer()
        return mounted
      },
      {
        ...options.startup,
        classPrefix: options.classPrefix,
        fullscreen: options.mode === 'standalone',
        onRetryError: reportRetryError,
        signal,
      },
    )
  } catch (error) {
    if (!signal.aborted && (!mounted || ready)) {
      unmount()
      releaseContainer()
      void reportError(error, 'designer.startup.load')
    }
    throw error
  } finally {
    releaseContainer()
    observer?.disconnect()
    signal.removeEventListener('abort', unmount)
  }

  function unmount(): void {
    mounted?.unmount()
  }

  function checkContainer(): void {
    abortIfDetached()
    signal.throwIfAborted()
  }

  function abortIfDetached(): void {
    if (!container.isConnected) {
      lifetime.abort(
        new DOMException('Designer container was detached', 'AbortError'),
      )
    }
  }

  function reportRetryError(error: unknown): Promise<void> {
    return reportError(error, 'designer.startup.retry')
  }

  async function reportError(error: unknown, source: string): Promise<void> {
    const runtime = options.studio?.errors ?? options.errors
    try {
      const report = options.onError ?? (runtime ? undefined : console.error)
      report?.(error)
    } catch (reportError) {
      console.error(reportError)
    }
    if (runtime) {
      try {
        await runtime.capture(error, { source })
      } catch (captureError) {
        console.error(captureError)
      }
    }
  }
}

/** 监听包含容器的文档和各级 Shadow DOM，检测脱离。 */
function observeContainer(
  container: HTMLElement,
  check: () => void,
): MutationObserver {
  const observer = new MutationObserver(check)
  let root = container.getRootNode()
  while (true) {
    observer.observe(root, { childList: true, subtree: true })
    if (!(root instanceof ShadowRoot)) {
      return observer
    }
    root = root.host.getRootNode()
  }
}
