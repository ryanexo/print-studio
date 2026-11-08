import { createApp, h } from 'vue'

import { createPrintStudio } from '@/studio'

import type { MountedPrintDesigner, MountPrintDesignerOptions } from './types'

import { getStudioContext } from './facade/bindings'
import { createPresetDocument } from './presets'
import PrintDesigner from './print-designer.vue'

const containers = new WeakMap<HTMLElement, MountedPrintDesigner>()

export function mountPrintDesigner(
  container: HTMLElement,
  options: MountPrintDesignerOptions = {},
): MountedPrintDesigner {
  if (containers.has(container)) {
    throw new Error('A designer is already mounted in this container')
  }
  if (typeof document === 'undefined' || !(container instanceof HTMLElement)) {
    throw new Error('A designer requires an HTML container in a browser')
  }
  if (options.studio && getStudioContext(options.studio).root) {
    throw new Error('A designer is already mounted for this studio')
  }

  const studio =
    options.studio ??
    createPrintStudio({
      ...options,
      createDocument:
        options.createDocument ?? (() => createPresetDocument(options.presets)),
    })
  const mountNode = document.createElement('div')
  mountNode.style.height = '100%'
  let isUnmounted = false
  let isMounted = false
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
  const app = createApp({
    render() {
      return h(PrintDesigner, {
        'onDirty-change': options.onDirtyChange,
        onDispose: unmount,
        onError: failStartup,
        onReady: finishStartup,
        plugins: options.plugins,
        presets: options.presets,
        settings: options.settings,
        studio,
        ui: options.ui,
        zIndex: options.zIndex,
      })
    },
  })
  const designer: MountedPrintDesigner = { ready, studio, unmount }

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

  function unmount(): void {
    if (isUnmounted) {
      return
    }
    isUnmounted = true
    offError()
    if (!isReady) {
      rejectReady(
        new DOMException('Designer unmounted before ready', 'AbortError'),
      )
    }
    if (isMounted) {
      app.unmount()
    }
    mountNode.remove()
    containers.delete(container)
    if (!options.studio) {
      studio.dispose()
    }
  }

  app.config.errorHandler = (error) => {
    failStartup(error)
    void studio.errors.capture(error, { source: 'designer.mount' })
  }
  void ready.catch(() => {})
  containers.set(container, designer)
  container.append(mountNode)
  try {
    app.mount(mountNode)
    isMounted = true
    return designer
  } catch (error) {
    unmount()
    throw error
  }
}
