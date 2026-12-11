import type { Rect } from '../geometry'
import type { PdfDraw } from './pdf-draw'

import { trans } from '../../locales/runtime'
import { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from '../runtime-config'

export { DEFAULT_IMAGE_LOAD_TIMEOUT_MS } from '../runtime-config'

/**
 * 图片加载工具：设计器直接用 <img> 展示任意 URL；
 * PDF 解析器需要把图片转为 dataURL（http 图片尝试 fetch，失败返回 null）。
 */

/**
 * 加载图片元素：http(s) 图片自动启用跨域加载，支持超时与取消。
 *
 * @param src - 图片地址。
 * @param signal - 取消信号；中止后以 `signal.reason` 拒绝。
 * @param imageLoadTimeoutMs - 加载超时（毫秒）；传 `null` 表示不限时。
 * @returns 加载完成的图片元素。
 * @throws 加载失败时以错误对象拒绝，超时以 TimeoutError 拒绝。
 */
export function loadImageElement(
  src: string,
  signal?: AbortSignal,
  imageLoadTimeoutMs: null | number = DEFAULT_IMAGE_LOAD_TIMEOUT_MS,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const image = new Image()
    let timeout: ReturnType<typeof setTimeout> | undefined

    function cleanup(): void {
      image.onload = null
      image.onerror = null
      signal?.removeEventListener('abort', abort)
      if (timeout !== undefined) {
        clearTimeout(timeout)
      }
    }

    function abort(): void {
      cleanup()
      image.removeAttribute('src')
      reject(
        signal?.reason ??
          new DOMException('Image load timed out', 'TimeoutError'),
      )
    }

    signal?.addEventListener('abort', abort, { once: true })
    if (/^(https?:)?\/\//i.test(src)) {
      image.crossOrigin = 'anonymous'
    }
    image.onload = () => {
      cleanup()
      resolve(image)
    }
    image.onerror = () => {
      cleanup()
      reject(new Error(trans('core.image.loadFailed', { imageUrl: src })))
    }
    if (imageLoadTimeoutMs !== null) {
      timeout = setTimeout(() => {
        abort()
      }, imageLoadTimeoutMs)
    }
    image.src = src
  })
}

/** 判断 dataURL 是否为 PNG 或 JPEG 图片。 */
export function dataUrlFormat(src: string): 'JPEG' | 'PNG' | null {
  const match = /^data:image\/(png|jpe?g)/i.exec(src)
  if (!match) {
    return null
  }
  return match[1].toLowerCase() === 'png' ? 'PNG' : 'JPEG'
}

/**
 * 任意来源的图片 → dataURL。已是 PNG / JPEG dataURL 时原样返回；
 * 其余（webp / svg / http）统一经 canvas 转为 JPEG（有透明通道则转 PNG）。
 * 失败返回 null，调用方绘制占位框。
 */
export async function imageToDataUrl(
  src: string,
  signal?: AbortSignal,
  imageLoadTimeoutMs = DEFAULT_IMAGE_LOAD_TIMEOUT_MS,
): Promise<null | string> {
  signal?.throwIfAborted()
  if (/^data:image\/(png|jpe?g)/i.test(src)) {
    return src
  }
  try {
    const image = await loadImageElement(src, signal, imageLoadTimeoutMs)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, image.naturalWidth)
    canvas.height = Math.max(1, image.naturalHeight)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }
    ctx.drawImage(image, 0, 0)
    const hasAlpha = detectAlpha(ctx, canvas.width, canvas.height)
    return canvas.toDataURL(hasAlpha ? 'image/png' : 'image/jpeg', 0.92)
  } catch {
    signal?.throwIfAborted()
    return null
  }
}

function detectAlpha(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  // 采样检测透明像素，避免大图全量扫描
  const step = Math.max(1, Math.floor(Math.min(width, height) / 64))
  const data = ctx.getImageData(0, 0, width, height).data
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (data[(y * width + x) * 4 + 3] < 250) {
        return true
      }
    }
  }
  return false
}

/** 将已解码图片按完整显示、等比填满或拉伸绘入目标框，cover 不越过框边界。 */
export async function drawFittedImage(
  draw: PdfDraw,
  data: string,
  source: { height: number; width: number },
  box: Rect,
  fit: string,
): Promise<void> {
  if (fit === 'fill') {
    await draw.image(data, null, box.x, box.y, box.width, box.height)
    return
  }
  const scale = (fit === 'cover' ? Math.max : Math.min)(
    box.width / source.width,
    box.height / source.height,
  )
  const width = source.width * scale
  const height = source.height * scale
  const x = box.x + (box.width - width) / 2
  const y = box.y + (box.height - height) / 2
  if (fit === 'cover') {
    await draw.image(data, null, x, y, width, height, box)
  } else {
    await draw.image(data, null, x, y, width, height)
  }
}
