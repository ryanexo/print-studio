import { DesignerException } from '@/core/errors'
import { loadFrameHtml } from '@/core/render/frame'
import { trans } from '@/locales/runtime'
import previewColors from '@/styles/preview-colors.css?raw'

export interface PreviewHandle {
  close(): void
  element: HTMLIFrameElement
  warnings: string[]
}

export interface BrowserOutputOptions {
  container?: HTMLElement
  signal?: AbortSignal
  timeoutMs?: number
}

/** afterprint 事件未触达时，打印窗口的兜底清理延迟 */
const PRINT_CLEANUP_FALLBACK_MS = 60_000

function installPreviewTheme(
  frame: HTMLIFrameElement,
): (() => void) | undefined {
  const previewDocument = frame.contentDocument
  if (!previewDocument) {
    return undefined
  }

  const style = previewDocument.createElement('style')
  style.textContent = `${previewColors}
@media screen { body { background: var(--preview-canvas-background); } }`
  previewDocument.head.append(style)

  const hostRoot = frame.ownerDocument.documentElement
  const previewRoot = previewDocument.documentElement

  function syncTheme(): void {
    const mode = hostRoot.getAttribute('theme-mode')
    if (mode === null) {
      previewRoot.removeAttribute('theme-mode')
    } else {
      previewRoot.setAttribute('theme-mode', mode)
    }
  }

  syncTheme()
  const observer = new MutationObserver(syncTheme)
  observer.observe(hostRoot, { attributeFilter: ['theme-mode'] })

  return function disposePreviewTheme() {
    observer.disconnect()
  }
}

export function createBrowserOutput(getImageLoadTimeoutMs?: () => number) {
  const handles = new Set<PreviewHandle>()
  const pending = new Set<AbortController>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let disposed = false

  function dispose(): void {
    if (disposed) {
      return
    }
    disposed = true
    for (const controller of pending) {
      controller.abort()
    }
    for (const handle of handles) {
      handle.close()
    }
    for (const timer of timers) {
      clearTimeout(timer)
    }
    timers.clear()
  }

  function track(handle: PreviewHandle): PreviewHandle {
    if (disposed) {
      handle.close()
      throw new Error('Output runtime has been disposed')
    }
    const tracked: PreviewHandle = {
      close() {
        handle.close()
        handles.delete(tracked)
      },
      get element() {
        return handle.element
      },
      get warnings() {
        return handle.warnings
      },
    }
    handles.add(tracked)
    return tracked
  }

  async function open(
    html: string,
    options: BrowserOutputOptions = {},
    hidden = false,
  ): Promise<PreviewHandle> {
    if (disposed) {
      throw new Error('Output runtime has been disposed')
    }
    options.signal?.throwIfAborted()
    const controller = new AbortController()
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abort, { once: true })
    pending.add(controller)
    const frame = document.createElement('iframe')
    frame.title = trans('core.output.previewTitle')
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.style.cssText = hidden
      ? 'position:fixed;width:0;height:0;border:0;visibility:hidden'
      : 'width:100%;height:100%;border:0;background:white'
    let overlay: HTMLDivElement | undefined
    let disposePreviewTheme: (() => void) | undefined
    const handle: PreviewHandle = {
      close() {
        controller.abort()
        disposePreviewTheme?.()
        frame.remove()
        overlay?.remove()
        handles.delete(handle)
      },
      element: frame,
      warnings: [],
    }
    handles.add(handle)
    try {
      if (!hidden && !options.container) {
        overlay = document.createElement('div')
        overlay.style.cssText =
          'position:fixed;inset:0;z-index:2147483647;background:white;display:flex;flex-direction:column'
        const close = document.createElement('button')
        close.textContent = '×'
        close.setAttribute('aria-label', trans('core.output.closePreview'))
        close.onclick = () => handle.close()
        overlay.append(close, frame)
        document.body.append(overlay)
      } else {
        const container = options.container ?? document.body
        container.append(frame)
      }
      await loadFrameHtml(frame, html, {
        imageLoadTimeoutMs: getImageLoadTimeoutMs?.(),
        onWarning(message) {
          handle.warnings.push(message)
        },
        signal: controller.signal,
        timeoutMs: options.timeoutMs,
      })
      controller.signal.throwIfAborted()
      if (!hidden) {
        disposePreviewTheme = installPreviewTheme(frame)
      }
      return handle
    } catch (error) {
      handle.close()
      throw error
    } finally {
      pending.delete(controller)
      options.signal?.removeEventListener('abort', abort)
    }
  }

  async function print(
    html: string,
    options?: BrowserOutputOptions,
  ): Promise<string[]> {
    const handle = await open(html, options, true)
    const target = handle.element.contentWindow
    if (!target) {
      handle.close()
      throw new DesignerException(trans('core.output.windowUnavailable'), {
        code: 'print.frame-unavailable',
      })
    }
    function close(): void {
      if (cleanupTimer) {
        clearTimeout(cleanupTimer)
        timers.delete(cleanupTimer)
      }
      target?.removeEventListener('afterprint', close)
      handle.close()
    }
    target.addEventListener('afterprint', close, { once: true })
    const cleanupTimer = setTimeout(close, PRINT_CLEANUP_FALLBACK_MS)
    timers.add(cleanupTimer)
    try {
      target.focus()
      target.print()
      return handle.warnings
    } catch (error) {
      close()
      throw error
    }
  }

  return { dispose, preview: open, print, track }
}
