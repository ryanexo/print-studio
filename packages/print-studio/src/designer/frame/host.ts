import frameSource from 'virtual:print-studio-frame'

import type { DesignerFrameProps, mountDesignerView } from './view'

import { prefixBem, resolveClassPrefix } from '../../core/bem'
import { guardDocumentUnload } from '../services/document-unload-guard'
import { frameShared } from './shared'

/** 宿主页面与设计器 iframe 运行时之间的桥接对象。 */
export interface DesignerFrameBridge {
  /** 宿主与 iframe 共享的运行时依赖集合 */
  shared: typeof frameShared
  /** 由 iframe 内脚本调用以挂载设计器或打印预览视图 */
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
    // 浏览器的布局诊断保留在控制台，不作为设计器操作异常转发。
    if (
      event.error == null &&
      (event.message ===
        'ResizeObserver loop completed with undelivered notifications.' ||
        event.message === 'ResizeObserver loop limit exceeded')
    ) {
      return
    }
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
      `<!doctype html><html><head><meta charset="utf-8"><style>${frameSource.css.replaceAll('</style', '<\\/style')}</style></head><body><script>${frameSource.script.replaceAll('</script', '<\\/script')}</script></body></html>`,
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
