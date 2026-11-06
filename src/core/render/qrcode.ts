/**
 * 二维码渲染原语：用 node-qrcode 的同步 create 拿到模块矩阵后自行绘制，
 * 从而完全控制颜色 / 静默区 / 缩放，HTML 与 PDF 共用一套视觉。
 */

import QRCode from 'qrcode'

export interface QrCodeOptions {
  background: string
  color: string
  level: 'H' | 'L' | 'M' | 'Q'
  /** 静默区（模块数） */
  margin: number
  value: string
  version?: number
}

export function renderQrCanvas(
  options: QrCodeOptions,
  sizePx: number,
  scale = 3,
): HTMLCanvasElement | null {
  if (!options.value) {
    return null
  }
  try {
    const qr = QRCode.create(options.value, {
      errorCorrectionLevel: options.level,
      version:
        options.version && options.version > 0 ? options.version : undefined,
    })
    const modules = qr.modules.size
    const data = qr.modules.data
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

export function qrCanvasToDataUrl(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}
