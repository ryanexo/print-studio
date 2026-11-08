import frameSource from 'virtual:print-studio-frame'

import type { DesignerFrameProps, mountDesignerView } from './view'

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
  frame.title = 'Print Studio'
  frame.className = 'print-studio-frame'
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0'
  let disposeView: (() => void) | undefined
  let disposed = false
  let view: null | Window = null

  function dispose(): void {
    if (disposed) {
      return
    }

    disposed = true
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

  container.append(frame)
  try {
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

        disposeView = mount(owner.body, props)
      },
    }
    owner.open()
    Object.assign(view, { __PRINT_STUDIO_FRAME__: bridge })
    view.addEventListener('error', captureError)
    view.addEventListener('unhandledrejection', captureRejection)
    owner.write(
      `<!doctype html><html theme-mode="dark"><head><meta charset="utf-8"><style>${frameSource.css.replaceAll('</style', '<\\/style')}</style></head><body><script>${frameSource.script.replaceAll('</script', '<\\/script')}</script></body></html>`,
    )
    owner.close()
    if (!disposeView) {
      throw new Error('The designer iframe runtime failed to start')
    }

    return dispose
  } catch (error) {
    dispose()
    throw error
  }
}
