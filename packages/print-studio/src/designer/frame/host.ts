import frameSource from 'virtual:print-studio-frame'

import { prefixBem, resolveClassPrefix } from '@/core/bem'
import { guardDocumentUnload } from '@/designer/services/document-unload-guard'

import type { DesignerFrameProps, mountDesignerView } from './view'

import { prefixStyles } from './class-prefix-styles'
import { frameShared } from './shared'

export interface DesignerFrameBridge {
  shared: typeof frameShared
  start(mount: typeof mountDesignerView): void
}

export function createDesignerFrame(
  container: HTMLElement,
  props: DesignerFrameProps,
): () => void {
  const frame = container.ownerDocument.createElement('iframe')
  const classPrefix = resolveClassPrefix(
    props.classPrefix ?? props.context?.classPrefix,
  )
  frame.title = 'Print Studio'
  frame.className = prefixBem('print-studio-frame', classPrefix)
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0'
  let disposeView: (() => void) | undefined
  let disposed = false
  let view: null | Window = null
  const hostWindow = container.ownerDocument.defaultView
  const { context } = props
  let stopUnloadGuard: (() => void) | undefined

  function dispose(): void {
    if (disposed) {
      return
    }

    disposed = true
    stopUnloadGuard?.()
    view?.removeEventListener('error', captureError)
    view?.removeEventListener('unhandledrejection', captureRejection)

    try {
      disposeView?.()
    } finally {
      frame.remove()
    }
  }

  function captureError(event: ErrorEvent): void {
    props.onError(event.error ?? new Error(event.message))
  }

  function captureRejection(event: PromiseRejectionEvent): void {
    props.onError(event.reason)
  }

  try {
    container.append(frame)
    const owner = frame.contentDocument
    view = frame.contentWindow
    if (!owner || !view) {
      throw new Error('Unable to initialize the designer iframe')
    }

    const bridge: DesignerFrameBridge = {
      shared: frameShared,
      start(mount) {
        if (disposed) {
          return
        }

        disposeView = mount(owner.body, { ...props, classPrefix })
      },
    }
    owner.open()
    Object.assign(view, { __PRINT_STUDIO_FRAME__: bridge })
    view.addEventListener('error', captureError)
    view.addEventListener('unhandledrejection', captureRejection)
    owner.write(
      `<!doctype html><html><head><meta charset="utf-8"><style>${prefixStyles(frameSource.css, classPrefix).replaceAll('</style', '<\\/style')}</style></head><body><script>${frameSource.script.replaceAll('</script', '<\\/script')}</script></body></html>`,
    )
    owner.close()
    if (!disposeView) {
      throw new Error('The designer iframe runtime failed to start')
    }

    if (hostWindow && context && !props.preview && !disposed) {
      stopUnloadGuard = guardDocumentUnload(
        hostWindow,
        () => context.store().document.dirty,
      )
    }

    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
