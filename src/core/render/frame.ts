import { DesignerException } from '@/core/errors'
import { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from '@/core/runtime-config'
import { trans } from '@/locales/runtime'

import { copyLoadedFonts } from './fonts'

export interface FrameResourceProgress {
  loaded: number
  total: number
}

export function loadFrameHtml(
  frame: HTMLIFrameElement,
  html: string,
  options: {
    imageLoadTimeoutMs?: number
    onProgress?: (progress: FrameResourceProgress) => void
    onWarning?: (message: string) => void
    signal?: AbortSignal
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
      placeholder.className = 'print-image__failure'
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
