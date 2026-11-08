import { DesignerException } from '@/core/errors'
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
    const timeout = setTimeout(() => {
      finish(new DesignerException(trans('core.frame.loadTimeout')))
    }, options.timeoutMs ?? 60000)
    const interval = setInterval(reportProgress, 100)

    function finish(error?: unknown): void {
      if (settled) {
        return
      }
      settled = true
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
      if (settled || !document || document === previousDocument) {
        return
      }
      const images = Array.from(document.images)
      options.onProgress?.({
        loaded: images.filter(
          (image) => image.complete && image.naturalWidth > 0,
        ).length,
        total: images.length,
      })
    }

    async function checkResources(): Promise<void> {
      const document = frame.contentDocument
      if (!document || document === previousDocument || checking || settled) {
        return
      }
      checking = true
      try {
        copyLoadedFonts(document)
        reportProgress()
        await Promise.all(
          Array.from(document.images).map(async (image) => {
            if (!image.complete || image.naturalWidth === 0) {
              showImageFailure(image)
              return
            }
            if (typeof image.decode === 'function') {
              try {
                await image.decode()
              } catch {
                showImageFailure(image)
              }
            }
          }),
        )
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
        finish(error)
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
      placeholder.textContent = trans('core.image.loadFailedHint')
      placeholder.title = message
      image.replaceWith(placeholder)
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
