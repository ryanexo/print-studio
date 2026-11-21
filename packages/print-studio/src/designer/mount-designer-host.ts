import type { Designer } from '@/designer-types'

import type { StartupWorkspace } from './startup/bootstrap'
import type { DesignerHostViewOptions, MountedDesigner } from './types'

import { getDesignerContext, onDesignerDispose } from './facade/bindings'
import { createDesignerBootstrap } from './startup/bootstrap'

const containers = new WeakMap<HTMLElement, MountedDesigner>()
const studios = new WeakSet<Designer>()

export function mountDesignerHost(
  studio: Designer,
  container: HTMLElement,
  options: DesignerHostViewOptions,
  onUnmount?: () => void,
): MountedDesigner {
  if (containers.has(container)) {
    throw new Error('A designer is already mounted in this container')
  }
  if (typeof document === 'undefined' || !(container instanceof HTMLElement)) {
    throw new Error('A designer requires an HTML container in a browser')
  }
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
      containers.delete(container)
      studios.delete(studio)
      onUnmount?.()
    }
  }

  void ready.catch(() => {})
  containers.set(container, designer)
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
