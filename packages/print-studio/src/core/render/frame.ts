import { trans } from '../../locales/runtime'
import { DesignerException } from '../errors'
import { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from '../runtime-config'
import { copyLoadedFonts } from './fonts'

/** 页面框架内资源的加载进度：已成功加载的图片数与图片总数。 */
export interface FrameResourceProgress {
  /** 已成功加载的图片数（已完成且解码宽度大于 0）。 */
  loaded: number
  /** 文档中的图片总数。 */
  total: number
}

/**
 * 将 HTML 写入 iframe 并等待其渲染资源就绪。
 *
 * 解析流程：设置 `frame.srcdoc` 触发加载；加载过程中跟踪图片进度，
 * 超时或解码失败的图片替换为占位框并通过 `onWarning` 告警；图片全部
 * 解码、字体就绪后 Promise 完成。
 *
 * @param frame - 目标 iframe 元素。
 * @param html - 要写入的完整 HTML 文档字符串。
 * @param options - 加载选项。
 * @throws DesignerException 整体超时（缺省 60 秒）或字体加载失败时抛出。
 * @throws DOMException `options.signal` 中止时以 AbortError 拒绝。
 *
 * @example
 * ```ts
 * await loadFrameHtml(frameEl, html, {
 *   onProgress: (progress) => updateProgress(progress),
 *   onWarning: (message) => warnings.push(message),
 *   signal,
 * })
 * ```
 */
export function loadFrameHtml(
  frame: HTMLIFrameElement,
  html: string,
  options: {
    /** 单张图片的加载超时（毫秒）；超时后替换为占位框并告警，缺省使用全局图片加载超时。 */
    imageLoadTimeoutMs?: number
    /** 图片加载进度回调，约每 100 毫秒上报一次。 */
    onProgress?: (progress: FrameResourceProgress) => void
    /** 告警回调：图片加载失败时收到消息。 */
    onWarning?: (message: string) => void
    /** 取消信号；中止后 Promise 以 AbortError 拒绝。 */
    signal?: AbortSignal
    /** 整体加载超时（毫秒）；超时后 Promise 拒绝，缺省为 60000。 */
    timeoutMs?: number
  } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const previousDocument = frame.contentDocument
    let settled = false
    let checking = false
    const resources = new AbortController()
    const pendingImages = new WeakMap<HTMLImageElement, number>()
    const imageLoadTimeoutMs =
      options.imageLoadTimeoutMs ?? DEFAULT_IMAGE_LOAD_TIMEOUT_MS
    const timeout = setTimeout(() => {
      finish(new DesignerException(trans('core.frame.loadTimeout')))
    }, options.timeoutMs ?? 60000)
    const interval = setInterval(reportProgress, 100)

    function finish(error?: unknown): void {
      if (settled) {
        return
      }
      settled = true
      resources.abort()
      clearTimeout(timeout)
      clearInterval(interval)
      frame.removeEventListener('load', onLoad)
      options.signal?.removeEventListener('abort', onAbort)
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }

    function onAbort(): void {
      finish(new DOMException('Aborted', 'AbortError'))
    }

    function reportProgress(): void {
      const document = frame.contentDocument
      if (
        settled ||
        !document ||
        document === previousDocument ||
        document.readyState === 'loading'
      ) {
        return
      }
      const images = Array.from(document.images)
      for (const image of images) {
        const start = pendingImages.get(image) ?? Date.now()
        pendingImages.set(image, start)
        if (!image.complete) {
          if (Date.now() - start >= imageLoadTimeoutMs) {
            showImageFailure(image)
          }
        }
      }
      const currentImages = Array.from(document.images)
      if (currentImages.every((image) => image.complete)) {
        void checkResources()
      }
      options.onProgress?.({
        loaded: images.filter(
          (image) => image.complete && image.naturalWidth > 0,
        ).length,
        total: images.length,
      })
    }

    async function checkResources(): Promise<void> {
      const document = frame.contentDocument
      if (
        !document ||
        document === previousDocument ||
        document.readyState === 'loading' ||
        checking ||
        settled
      ) {
        return
      }
      checking = true
      try {
        copyLoadedFonts(document)
        await Promise.all(
          Array.from(document.images).map(async (image) => {
            const startedAt = pendingImages.get(image) ?? Date.now()
            pendingImages.set(image, startedAt)
            if (!image.complete) {
              if (Date.now() - startedAt >= imageLoadTimeoutMs) {
                showImageFailure(image)
              }
              return
            }
            if (image.naturalWidth === 0) {
              showImageFailure(image)
              return
            }
            const remainingMs = imageLoadTimeoutMs - (Date.now() - startedAt)
            if (remainingMs <= 0) {
              showImageFailure(image)
              return
            }
            try {
              await waitForImageDecode(image, remainingMs)
            } catch {
              showImageFailure(image)
            }
          }),
        )
        if (Array.from(document.images).some((image) => !image.complete)) {
          checking = false
          return
        }
        if (document.fonts) {
          document.body.getBoundingClientRect()
          await document.fonts.ready
          document.fonts.forEach?.((font) => {
            if (font.status === 'error') {
              throw new DesignerException(
                trans('core.font.loadFailed', { font: font.family }),
                {
                  code: 'render.font-load-failed',
                },
              )
            }
          })
        }
        finish()
      } catch (error) {
        checking = false
        finish(error)
      }
    }

    async function waitForImageDecode(
      image: HTMLImageElement,
      timeoutMs: number,
    ): Promise<void> {
      if (typeof image.decode !== 'function') {
        return
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      let abortDecode: (() => void) | undefined
      try {
        resources.signal.throwIfAborted()
        await Promise.race([
          image.decode(),
          new Promise<never>((_, reject) => {
            abortDecode = () => reject(resources.signal.reason)
            resources.signal.addEventListener('abort', abortDecode, {
              once: true,
            })
            timer = setTimeout(() => {
              reject(new DOMException('Image decode timed out', 'TimeoutError'))
            }, timeoutMs)
          }),
        ])
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer)
        }
        if (abortDecode) {
          resources.signal.removeEventListener('abort', abortDecode)
        }
      }
    }

    function showImageFailure(image: HTMLImageElement): void {
      if (settled) {
        return
      }
      const message = trans('core.image.loadFailed', {
        imageUrl: image.currentSrc || image.getAttribute('src') || '',
      })
      const placeholder = image.ownerDocument.createElement('div')
      placeholder.dataset.printImageFailure = ''
      placeholder.style.cssText = image.style.cssText
      Object.assign(placeholder.style, {
        alignItems: 'center',
        background: '#f3f3f3',
        border: '1px dashed #999999',
        boxSizing: 'border-box',
        color: '#666666',
        display: 'flex',
        fontSize: '12px',
        justifyContent: 'center',
        overflow: 'hidden',
        overflowWrap: 'anywhere',
        textAlign: 'center',
      })
      placeholder.textContent = image.alt || trans('core.image.loadFailedHint')
      placeholder.title = message
      image.replaceWith(placeholder)
      image.removeAttribute('src')
      options.onWarning?.(message)
    }

    function onLoad(): void {
      void checkResources()
    }

    frame.addEventListener('load', onLoad)
    options.signal?.addEventListener('abort', onAbort, { once: true })
    if (options.signal?.aborted) {
      onAbort()
      return
    }
    options.onProgress?.({ loaded: 0, total: 0 })
    frame.srcdoc = html
  })
}
