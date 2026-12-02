/**
 * 条形码渲染原语：基于 JsBarcode，提供 SVG（HTML 用，矢量打印质量更好）
 * 与 Canvas（PDF 用）两种输出，并做"包含缩放"处理以适配元素框。
 * 两种输出使用相同的原始参数，保证视觉一致。
 */

import JsBarcode from 'jsbarcode'

/** 条形码绘制参数。 */
export interface BarcodeOptions {
  /** 背景色。 */
  background: string
  /** 是否在条码下方显示文本值。 */
  displayValue: boolean
  /** 字号（pt） */
  fontSize: number
  /** 条码格式，如 `'CODE128'`、`'EAN13'`。 */
  format: string
  /** 条码颜色。 */
  lineColor: string
  /** 静默区边距（mm） */
  margin: number
}

/** 条形码渲染结果。 */
export interface BarcodeRenderResult {
  /** 内容高度（CSS px）。 */
  height: number
  /** SVG 标记，width/height 属性为原始渲染尺寸（CSS px） */
  svg: string
  /** 内容宽度（CSS px）。 */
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

/**
 * 将条形码渲染为 SVG 标记（HTML 端使用，矢量打印质量更好）。
 *
 * @returns SVG 字符串与内容宽高（CSS px）；值为空、与格式不匹配等渲染失败时
 * 返回 `null`，调用方显示占位提示。
 */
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

/**
 * 将条形码渲染为 Canvas（PDF 端使用）：保持纵横比居中放入目标框。
 *
 * @param value - 条码内容。
 * @param options - 条码绘制参数。
 * @param targetWidthPx - 目标框宽度（CSS px）。
 * @param targetHeightPx - 目标框高度（CSS px）。
 * @param scale - 物理像素放大倍数，提高打印清晰度；缺省为 3。
 * @returns 渲染后的 Canvas；值为空或渲染失败时返回 `null`。
 */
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
