import { trans } from '@/locales/runtime'
/**
 * 图片加载工具：设计器直接用 <img> 展示任意 URL；
 * PDF 解析器需要把图片转为 dataURL（http 图片尝试 fetch，失败返回 null）。
 */

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (/^https?:\/\//i.test(src)) {
      image.crossOrigin = 'anonymous'
    }
    image.onload = () => {
      resolve(image)
    }
    image.onerror = () => {
      reject(new Error(trans('core.image.loadFailed', { imageUrl: src })))
    }
    image.src = src
  })
}

/** 判断 dataURL 的图片格式（jsPDF 只直接支持 PNG / JPEG） */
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
export async function imageToDataUrl(src: string): Promise<null | string> {
  if (/^data:image\/(png|jpe?g)/i.test(src)) {
    return src
  }
  try {
    const image = await loadImageElement(src)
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
