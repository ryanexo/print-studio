import { createDesigner } from '@/create-designer'

import type { MountDesignerOptions, MountedDesigner } from './types'

import { getDesignerContext, onDesignerDispose } from './facade/bindings'
import { createDesignerFrame } from './frame/host'
import { createPresetDocument } from './presets'

const containers = new WeakMap<HTMLElement, MountedDesigner>()

export function attachDesigner(
  container: HTMLElement,
  options: MountDesignerOptions = {},
): MountedDesigner {
  if (containers.has(container)) {
    throw new Error('A designer is already mounted in this container')
  }
  if (typeof document === 'undefined' || !(container instanceof HTMLElement)) {
    throw new Error('A designer requires an HTML container in a browser')
  }
  if (options.studio && getDesignerContext(options.studio).root) {
    throw new Error('A view is already mounted for this designer')
  }

  const studio =
    options.studio ??
    createDesigner({
      ...options,
      createDocument:
        options.createDocument ??
        (options.presets
          ? () => createPresetDocument(options.presets)
          : undefined),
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
  const context = getDesignerContext(studio)

  function finishStartup(): void {
    if (!isUnmounted) {
      isReady = true
      resolveReady()
    }
  }

  function failStartup(error: unknown): void {
    if (!isReady) {
      rejectReady(error)
    }
  }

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
    disposeView?.()
    containers.delete(container)
    if (!options.studio) {
      studio.dispose()
    }
  }

  void ready.catch(() => {})
  containers.set(container, designer)
  const standalone = options.mode === 'standalone'
  const viewOptions = {
    context,
    'onDirty-change': options.onDirtyChange,
    onDispose: unmount,
    onError: captureError,
    onReady: finishStartup,
    onStartupFailure: failStartup,
    plugins: options.plugins,
    presets: options.presets,
    settings: options.settings,
    setup: options.setup,
    standalone,
    startup: options.startup,
    ui: options.ui,
    zIndex: options.zIndex,
  }

  async function mountStandalone(): Promise<void> {
    try {
      const { mountStandaloneView } = await import('./frame/standalone')
      if (!isUnmounted) {
        disposeView = mountStandaloneView(container, viewOptions)
        if (isUnmounted) {
          disposeView()
        }
      }
    } catch (error) {
      const reported = studio.errors.capture(error, {
        source: 'designer.mount',
      })
      failStartup(error)
      try {
        await reported
      } finally {
        unmount()
      }
    }
  }

  try {
    if (standalone) {
      void mountStandalone()
    } else {
      disposeView = createDesignerFrame(container, viewOptions)
      if (isUnmounted) {
        disposeView()
      }
    }
    return designer
  } catch (error) {
    unmount()
    throw error
  }
}
