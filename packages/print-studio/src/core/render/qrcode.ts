/**
 * 二维码渲染原语：用 node-qrcode 的同步 create 拿到模块矩阵后自行绘制，
 * 从而完全控制颜色 / 静默区 / 缩放，HTML 与 PDF 共用一套视觉。
 */

import QRCode from 'qrcode'

import type { Rect } from '../geometry'

/** 二维码默认静区宽度，单位为码元。 */
export const DEFAULT_QR_MARGIN = 4

/** 二维码绘制参数。 */
export interface QrCodeOptions {
  /** 背景色。 */
  background: string
  /** 前景色（模块颜色）。 */
  color: string
  /** 纠错级别。 */
  level: 'H' | 'L' | 'M' | 'Q'
  /** 静默区（模块数） */
  margin: number
  /** 编码内容。 */
  value: string
  /** 指定二维码版本（1–40）；缺省或非正数时自动选择。 */
  version?: number
}

function createQrModules(options: QrCodeOptions) {
  if (!options.value) {
    return null
  }
  try {
    const qr = QRCode.create(options.value, {
      errorCorrectionLevel: options.level,
      version:
        options.version && options.version > 0 ? options.version : undefined,
    })
    return qr.modules
  } catch {
    return null
  }
}

/** 返回含静区的整数模块坐标，供矢量输出使用。 */
export function qrModuleRuns(
  options: QrCodeOptions,
): null | { runs: Rect[]; size: number } {
  const modules = createQrModules(options)
  if (!modules) {
    return null
  }
  const { data, size } = modules
  const rectangles: Rect[] = []
  for (let row = 0; row < size; row++) {
    let start = -1
    for (let col = 0; col <= size; col++) {
      if (col < size && data[row * size + col]) {
        if (start < 0) {
          start = col
        }
      } else if (start >= 0) {
        rectangles.push({
          height: 1,
          width: col - start,
          x: options.margin + start,
          y: options.margin + row,
        })
        start = -1
      }
    }
  }
  return { runs: rectangles, size: size + options.margin * 2 }
}

/** 将模块坐标映射到页面上的正方形区域（mm）。 */
export function layoutQrCode(
  options: QrCodeOptions,
  bounds: Rect,
): null | Rect[] {
  const modules = qrModuleRuns(options)
  if (!modules) {
    return null
  }
  const step = bounds.width / modules.size
  return modules.runs.map((r) => {
    return {
      height: step,
      width: r.width * step,
      x: bounds.x + r.x * step,
      y: bounds.y + r.y * step,
    }
  })
}

/**
 * 将文本渲染为正方形二维码 Canvas。
 *
 * @param options - 二维码绘制参数。
 * @param sizePx - 画布尺寸（CSS px）。
 * @param scale - 物理像素放大倍数，提高打印清晰度；缺省为 3。
 * @returns 渲染后的 Canvas；内容为空或编码失败时返回 `null`。
 */
export function renderQrCanvas(
  options: QrCodeOptions,
  sizePx: number,
  scale = 3,
): HTMLCanvasElement | null {
  const matrix = createQrModules(options)
  if (!matrix) {
    return null
  }
  try {
    const { data, size: modules } = matrix
    const total = modules + options.margin * 2
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sizePx * scale))
    canvas.height = canvas.width
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }
    ctx.fillStyle = options.background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const cell = canvas.width / total
    ctx.fillStyle = options.color
    for (let row = 0; row < modules; row++) {
      for (let col = 0; col < modules; col++) {
        if (data[row * modules + col]) {
          const x = (col + options.margin) * cell
          const y = (row + options.margin) * cell
          // 向外扩 0.5 物理像素，避免缩放后出现接缝
          ctx.fillRect(x - 0.25, y - 0.25, cell + 0.5, cell + 0.5)
        }
      }
    }
    return canvas
  } catch {
    return null
  }
}

/** 将二维码 Canvas 序列化为 PNG dataURL。 */
export function qrCanvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}
