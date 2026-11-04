/**
 * 条形码渲染原语：基于 JsBarcode，提供 SVG（HTML 用，矢量打印质量更好）
 * 与 Canvas（PDF 用）两种输出，并做"包含缩放"处理以适配元素框。
 * 两种输出使用相同的原始参数，保证视觉一致。
 */

import JsBarcode from 'jsbarcode'

export interface BarcodeOptions {
  background: string
  displayValue: boolean
  /** 字号（pt） */
  fontSize: number
  format: string
  lineColor: string
  /** 静默区边距（mm） */
  margin: number
}

export interface BarcodeRenderResult {
  height: number
  /** SVG 标记，width/height 属性为原始渲染尺寸（CSS px） */
  svg: string
  /** 内容宽高（CSS px） */
  width: number
}

function barcodeRenderOptions(options: BarcodeOptions) {
  return {
    background: options.background,
    displayValue: options.displayValue,
    fontOptions: 'bold',
    fontSize: Math.round(options.fontSize * (96 / 72)),
    format: options.format,
    height: 60,
    lineColor: options.lineColor,
    margin: Math.max(2, options.margin * 3.78),
    textMargin: 1,
    width: 2,
  }
}

/** 渲染失败（值与格式不匹配等）返回 null，调用方显示占位提示 */
export function renderBarcodeSvg(
  value: string,
  options: BarcodeOptions,
): BarcodeRenderResult | null {
  if (!value) {
    return null
  }
  try {
    const svgElement = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'svg',
    )
    JsBarcode(svgElement, value, barcodeRenderOptions(options))
    const width = Number.parseFloat(svgElement.getAttribute('width') ?? '0')
    const height = Number.parseFloat(svgElement.getAttribute('height') ?? '0')
    return { height, svg: svgElement.outerHTML, width }
  } catch {
    return null
  }
}

/** 渲染到 canvas（同步），scale 为物理像素放大倍数，提高打印清晰度 */
export function renderBarcodeCanvas(
  value: string,
  options: BarcodeOptions,
  targetWidthPx: number,
  targetHeightPx: number,
  scale = 3,
): HTMLCanvasElement | null {
  if (!value) {
    return null
  }
  try {
    const natural = document.createElement('canvas')
    JsBarcode(natural, value, barcodeRenderOptions(options))
    // 包含缩放：保持条码纵横比，居中放入目标框
    const fit = Math.min(
      targetWidthPx / natural.width,
      targetHeightPx / natural.height,
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(targetWidthPx * scale))
    canvas.height = Math.max(1, Math.round(targetHeightPx * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return null
    }
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = options.background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const drawWidth = natural.width * fit * scale
    const drawHeight = natural.height * fit * scale
    ctx.drawImage(
      natural,
      (canvas.width - drawWidth) / 2,
      (canvas.height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    )
    return canvas
  } catch {
    return null
  }
}
