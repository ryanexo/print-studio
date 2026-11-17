import { trans } from '@/locales/runtime'

import type { RichTextLayout } from './rich-text-layout'

import { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from '../runtime-config'
import { escapeHtml, styleToString } from './html'
import { loadImageElement } from './image'

export type RichTextImageFit =
  'contain' | 'cover' | 'fill' | 'none' | 'scale-down'
/** 物理长度为 mm；宽度约束也接受相对内容宽度的百分比。 */
export type RichTextImageWidth = `${number}%` | number

export interface RichTextImage {
  alt?: string
  height?: number
  maxHeight?: number
  maxWidth?: RichTextImageWidth
  minHeight?: number
  minWidth?: RichTextImageWidth
  objectFit?: RichTextImageFit
  /** 水平、垂直百分比位置，默认均为 50。 */
  objectPosition?: [number, number]
  src: string
  type: 'image'
  width?: RichTextImageWidth
}

export interface RichTextImageBox {
  height: number
  image: RichTextImage
  width: number
}

export interface RichTextImageRenderOptions {
  imageLoadTimeoutMs?: number
  onWarning?: (message: string) => void
  signal?: AbortSignal
}

/** 每次绘制按 URL 去重并限制并发，不将网络状态写入文档。 */
export async function prepareRichTextImages(
  layout: RichTextLayout,
  options: RichTextImageRenderOptions = {},
): Promise<Map<string, HTMLImageElement | null>> {
  const sources = [
    ...new Set(
      layout.lines.flatMap((line) =>
        line.runs.flatMap((run) => (run.image ? [run.image.src] : [])),
      ),
    ),
  ]
  const images = new Map<string, HTMLImageElement | null>()
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < sources.length) {
      const source = sources[next++]
      const loaded = await loadRichTextImage(
        source,
        options.signal,
        options.imageLoadTimeoutMs,
      )
      images.set(source, loaded)
      if (!loaded) {
        options.onWarning?.(
          trans('core.image.loadFailed', { imageUrl: source }),
        )
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, sources.length) }, worker))
  options.signal?.throwIfAborted()
  return images
}

export function sanitizeRichTextImageSrc(value: string): string | undefined {
  const source = value.trim()
  if (
    !source ||
    source.includes('\\') ||
    Array.from(source).some((character) => {
      const code = character.charCodeAt(0)
      return code <= 32 || code === 127
    })
  ) {
    return undefined
  }
  if (/^data:/iu.test(source)) {
    return /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z\d+/=]+$/iu.test(
      source,
    )
      ? source
      : undefined
  }
  if (/^(?:https?:|blob:)/iu.test(source) || !/^[^/?#]*:/u.test(source)) {
    return source
  }
  return undefined
}

export function isRichTextImage(value: Record<string, unknown>): boolean {
  const positiveLength = (length: unknown): boolean => {
    return (
      length === undefined ||
      (typeof length === 'number' &&
        Number.isFinite(length) &&
        length >= 0 &&
        length <= 100000)
    )
  }
  const widthLength = (length: unknown): boolean => {
    return (
      positiveLength(length) ||
      (typeof length === 'string' &&
        /^\d+(?:\.\d+)?%$/u.test(length) &&
        Number.parseFloat(length) <= 10000)
    )
  }
  return (
    typeof value.src === 'string' &&
    (value.src === '' || sanitizeRichTextImageSrc(value.src) !== undefined) &&
    (value.alt === undefined || typeof value.alt === 'string') &&
    [value.width, value.minWidth, value.maxWidth].every(widthLength) &&
    [value.height, value.minHeight, value.maxHeight].every(positiveLength) &&
    (value.objectFit === undefined ||
      (typeof value.objectFit === 'string' &&
        ['contain', 'cover', 'fill', 'none', 'scale-down'].includes(
          value.objectFit,
        ))) &&
    (value.objectPosition === undefined ||
      (Array.isArray(value.objectPosition) &&
        value.objectPosition.length === 2 &&
        value.objectPosition.every(
          (position) =>
            typeof position === 'number' &&
            Number.isFinite(position) &&
            Math.abs(position) <= 10000,
        )))
  )
}

export function resolveRichTextImageBox(
  image: RichTextImage,
  availableWidth: number,
): RichTextImageBox {
  const resolveWidth = (
    value: RichTextImageWidth | undefined,
    fallback: number,
  ): number => {
    return typeof value === 'string'
      ? (Number.parseFloat(value) * availableWidth) / 100
      : (value ?? fallback)
  }
  // 300 × 150 CSS px 的确定性默认框，不依赖网络响应时机。
  let width = resolveWidth(
    image.width,
    image.height === undefined ? (300 * 25.4) / 96 : image.height * 2,
  )
  width = Math.max(
    resolveWidth(image.minWidth, 0),
    Math.min(width, resolveWidth(image.maxWidth, Infinity)),
  )
  const height = Math.max(
    image.minHeight ?? 0,
    Math.min(image.height ?? width / 2, image.maxHeight ?? Infinity),
  )
  const scale = width > 0 ? Math.min(1, availableWidth / width) : 1
  return { height: height * scale, image, width: width * scale }
}

export function renderRichTextImage(
  image: RichTextImage,
  style: Record<string, number | string | undefined> | string = {},
): string {
  const src = sanitizeRichTextImageSrc(image.src)
  const position = image.objectPosition ?? [50, 50]
  const lengthCss = (
    value: RichTextImageWidth | undefined,
  ): string | undefined => {
    if (value === undefined) {
      return undefined
    }
    return typeof value === 'string' ? value : `${value}mm`
  }
  const css = styleToString({
    aspectRatio: '2 / 1',
    backgroundColor: '#f3f3f3',
    display: 'inline-block',
    height: lengthCss(image.height) ?? 'auto',
    maxHeight: lengthCss(image.maxHeight),
    maxWidth: lengthCss(image.maxWidth) ?? '100%',
    minHeight: lengthCss(image.minHeight),
    minWidth: lengthCss(image.minWidth),
    objectFit: image.objectFit ?? 'contain',
    objectPosition: `${position[0]}% ${position[1]}%`,
    width:
      lengthCss(image.width) ??
      `${image.height === undefined ? (300 * 25.4) / 96 : image.height * 2}mm`,
    ...(typeof style === 'string' ? {} : style),
  })
  const imageStyle =
    typeof style === 'string' ? `${css};${escapeHtml(style)}` : css
  const alt = image.alt ?? trans('core.image.loadFailedHint')
  if (!src) {
    return `<span class="print-image__failure" role="img" aria-label="${escapeHtml(alt)}" style="${imageStyle};background:#f3f3f3;color:#666666;overflow:hidden">${escapeHtml(alt)}</span>`
  }
  return `<img data-rich-text-image="true" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" style="${imageStyle}" />`
}

/** 有界等待；失败由调用方在原图片框内降级，取消仍向上传播。 */
export async function loadRichTextImage(
  src: string,
  signal?: AbortSignal,
  imageLoadTimeoutMs = DEFAULT_IMAGE_LOAD_TIMEOUT_MS,
): Promise<HTMLImageElement | null> {
  signal?.throwIfAborted()
  const safe = sanitizeRichTextImageSrc(src)
  if (!safe) {
    return null
  }
  const controller = new AbortController()
  const abort = (): void => controller.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  const timeout = setTimeout(() => controller.abort(), imageLoadTimeoutMs)
  try {
    const image = await loadImageElement(safe, controller.signal, null)
    controller.signal.throwIfAborted()
    if (typeof image.decode === 'function') {
      await new Promise<void>((resolve, reject) => {
        const abortDecode = (): void => reject(controller.signal.reason)
        controller.signal.addEventListener('abort', abortDecode, { once: true })
        image.decode().then(
          () => {
            controller.signal.removeEventListener('abort', abortDecode)
            resolve()
          },
          (error: unknown) => {
            controller.signal.removeEventListener('abort', abortDecode)
            reject(error)
          },
        )
      })
    }
    return image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null
  } catch {
    signal?.throwIfAborted()
    return null
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', abort)
  }
}

export function fitRichTextImage(
  image: RichTextImage,
  box: { height: number; width: number },
  natural: { height: number; width: number },
) {
  let width = box.width
  let height = box.height
  const fit = image.objectFit ?? 'contain'
  if (fit !== 'fill') {
    let scale = Math.min(box.width / natural.width, box.height / natural.height)
    if (fit === 'cover') {
      scale = Math.max(box.width / natural.width, box.height / natural.height)
    } else if (fit === 'none') {
      scale = 25.4 / 96
    } else if (fit === 'scale-down') {
      scale = Math.min(scale, 25.4 / 96)
    }
    width = natural.width * scale
    height = natural.height * scale
  }
  const position = image.objectPosition ?? [50, 50]
  return {
    height,
    width,
    x: ((box.width - width) * position[0]) / 100,
    y: ((box.height - height) * position[1]) / 100,
  }
}
