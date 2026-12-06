import type { Designer } from '../designer-types'
import type { StartupWorkspace } from './startup/bootstrap'
import type { DesignerHostViewOptions, MountedDesigner } from './types'

import { getDesignerContext, onDesignerDispose } from './facade/bindings'
import { createDesignerBootstrap } from './startup/bootstrap'
import { reserveDesignerContainer } from './startup/mount-container'

/** 已挂载过视图的设计器实例记录，用于防止同一实例重复挂载视图。 */
const studios = new WeakSet<Designer>()

/**
 * 将设计器门面的可视化视图挂载到容器，驱动启动流水线并交付句柄。
 *
 * 调用方通常经 `createDesigner().mount()` 或 `attachDesigner()` 间接触发；
 * 同一容器或同一门面同时只允许一个视图。
 *
 * @param studio - 设计器门面。
 * @param container - 挂载容器元素。
 * @param options - 视图与启动选项。
 * @param onUnmount - 视图卸载（含启动失败自动卸载）后的回调。
 * @param releaseContainer - 上游预留的容器占用释放函数；缺省时在本入口预留。
 * @returns 已挂载的设计器句柄；启动失败时 `ready` reject 并自动卸载。
 * @throws 容器重复挂载、容器无效或该门面已有视图时抛出错误。
 */
export function mountDesignerHost(
  studio: Designer,
  container: HTMLElement,
  options: DesignerHostViewOptions,
  onUnmount?: () => void,
  releaseContainer = reserveDesignerContainer(container),
): MountedDesigner {
  try {
    return mountReservedView(
      studio,
      container,
      options,
      releaseContainer,
      onUnmount,
    )
  } catch (error) {
    releaseContainer()
    throw error
  }
}

function mountReservedView(
  studio: Designer,
  container: HTMLElement,
  options: DesignerHostViewOptions,
  releaseContainer: () => void,
  onUnmount?: () => void,
): MountedDesigner {
  const context = getDesignerContext(studio)
  if (studios.has(studio) || context.root) {
    throw new Error('A view is already mounted for this designer')
  }

  const standalone = options.mode === 'standalone'
  const bootstrap = createDesignerBootstrap(context, container, {
    ...options,
    standalone,
  })
  let isUnmounted = false
  let disposeView: (() => void) | undefined
  let isReady = false
  let resolveReady: () => void
  let rejectReady: (error: unknown) => void
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve
    rejectReady = reject
  })
  const offError = studio.errors.subscribe((event) => {
    if (!isUnmounted) {
      options.onError?.(event.error)
    }
  })
  const designer: MountedDesigner = { ready, studio, unmount }
  const offDispose = onDesignerDispose(studio, unmount)

  function captureError(error: unknown): void {
    void studio.errors.capture(error, { source: 'designer.mount' })
  }

  function unmount(): void {
    if (isUnmounted) {
      return
    }
    isUnmounted = true
    offError()
    offDispose()
    if (!isReady) {
      rejectReady(
        new DOMException('Designer unmounted before ready', 'AbortError'),
      )
    }
    try {
      bootstrap.dispose()
    } finally {
      releaseView()
    }
  }

  function releaseView(): void {
    try {
      disposeView?.()
    } catch (error) {
      void context.errors.capture(error, { source: 'designer.cleanup' })
    } finally {
      releaseContainer()
      studios.delete(studio)
      onUnmount?.()
    }
  }

  void ready.catch(() => {})
  studios.add(studio)

  async function loadView(): Promise<StartupWorkspace> {
    let mount: typeof import('./frame/standalone').mountStandaloneView
    if (standalone) {
      const module = await import('./frame/standalone')
      mount = module.mountStandaloneView
    } else {
      const module = await import('./frame/host')
      mount = module.createDesignerFrame
    }
    bootstrap.signal.throwIfAborted()

    let workspace: StartupWorkspace | undefined
    disposeView = mount(container, {
      classPrefix: options.classPrefix,
      context,
      'onDirty-change': options.onDirtyChange,
      onDispose: unmount,
      onError: captureError,
      registerWorkspace(view) {
        workspace = view
      },
      standalone,
      ui: options.ui,
    })
    if (isUnmounted) {
      disposeView()
      bootstrap.signal.throwIfAborted()
    }
    if (!workspace) {
      throw new Error('The designer workspace failed to mount')
    }
    return workspace
  }

  async function start(): Promise<void> {
    try {
      await bootstrap.run(loadView)
      if (!isUnmounted) {
        isReady = true
        resolveReady()
      }
    } catch (error) {
      if (isUnmounted) {
        return
      }
      rejectReady(error)
      if (!options.startup?.onRetry || options.startup.showLoading === false) {
        unmount()
      }
    }
  }

  // 先交付句柄，阶段回调才能在首次通知中取消挂载。
  queueMicrotask(() => void start())
  return designer
}
