import { DesignerException } from '../core/errors'
import { loadFrameHtml } from '../core/render/frame'
import { trans } from '../locales/runtime'
import darkTheme from '../styles/dark-theme.css?raw'
import previewColors from '../styles/preview-colors.css?raw'

/** 预览句柄：持有承载输出的 iframe，由调用方控制关闭时机。 */
export interface PreviewHandle {
  /** 关闭预览：移除 iframe 与遮罩层，并中止关联的加载任务。 */
  close(): void
  /** 承载输出的 iframe 元素，可插入宿主页面的任意容器。 */
  element: HTMLIFrameElement
  /** 帧内资源加载产生的告警。 */
  warnings: string[]
}

/** 浏览器输出（预览 / 打印）选项。 */
export interface BrowserOutputOptions {
  /** iframe 的挂载容器；缺省时全屏遮罩展示预览。 */
  container?: HTMLElement
  /** 外部取消信号；中止后中止加载并关闭已打开的帧。 */
  signal?: AbortSignal
  /** 帧内容加载的超时上限（毫秒）。 */
  timeoutMs?: number
}

/** afterprint 事件未触达时，打印窗口的兜底清理延迟 */
const PRINT_CLEANUP_FALLBACK_MS = 60_000

/** 向预览 iframe 注入预览主题样式，并跟随宿主 `theme-mode` 属性同步外观；返回清理函数。 */
function installPreviewTheme(
  frame: HTMLIFrameElement,
): (() => void) | undefined {
  const previewDocument = frame.contentDocument
  if (!previewDocument) {
    return undefined
  }

  const style = previewDocument.createElement('style')
  style.textContent = `${darkTheme}\n${previewColors}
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

/**
 * 创建浏览器输出运行时：在 iframe 中打开 HTML 预览或调起浏览器打印，
 * 并统一管理预览句柄、进行中的加载与清理定时器。
 *
 * @param getImageLoadTimeoutMs - 读取单张图片加载上限（毫秒）的钩子。
 * @returns `preview`（打开预览）、`print`（调起打印）、`track`（纳入托管的句柄）与 `dispose`。
 */
export function createBrowserOutput(getImageLoadTimeoutMs?: () => number) {
  const handles = new Set<PreviewHandle>()
  const pending = new Set<AbortController>()
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let disposed = false

  /** 释放运行时：中止进行中的加载、关闭全部预览句柄并清空定时器；重复调用无副作用。 */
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

  /** 将外部创建的预览句柄纳入托管：dispose 时自动关闭；运行时已释放则立即关闭并抛错。 */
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

  /** 在 iframe 中加载 HTML 并返回预览句柄；`hidden` 时创建不可见帧（供打印使用），缺省时全屏遮罩展示。 */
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

  /** 在隐藏 iframe 中调起浏览器打印；`afterprint` 事件或兜底定时器触发后清理帧。 */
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
