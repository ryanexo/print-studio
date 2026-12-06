import frameSource from 'virtual:print-studio-frame'

import type { DesignerFrameProps, mountDesignerView } from './view'

import { listenBrowserErrors } from '../../components/error-fallback/browser'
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
  const hostWindow = container.ownerDocument.defaultView
  const { context } = props
  let stopBrowserErrors: (() => void) | undefined
  let stopUnloadGuard: (() => void) | undefined

  function dispose(): void {
    if (disposed) {
      return
    }

    disposed = true
    stopUnloadGuard?.()
    stopBrowserErrors?.()

    try {
      disposeView?.()
    } finally {
      frame.remove()
    }
  }

  try {
    container.append(frame)
    const owner = frame.contentDocument
    const view = frame.contentWindow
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
    stopBrowserErrors = listenBrowserErrors((error) => props.onError(error), {
      target: view,
    })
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
