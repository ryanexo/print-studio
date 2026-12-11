/**
 * 条形码渲染原语：基于 JsBarcode，为预览、HTML 和 PDF 提供条码绘制数据。
 */

import JsBarcode from 'jsbarcode'

import type { Rect } from '../geometry'
import type { PdfDraw } from './pdf-draw'

import { mmToPt } from '../units'

/** 编码器的原始单模块宽度（CSS px），用于计算输出后的物理宽度。 */
export const BARCODE_MODULE_PX = 2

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

/** 条码的固有大小、条纹和文本锚点，单位为 CSS px。 */
export interface BarcodeLayout {
  bars: Rect[]
  height: number
  labels: {
    align: 'center' | 'left' | 'right'
    fontSize: number
    text: string
    x: number
    y: number
  }[]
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
    width: BARCODE_MODULE_PX,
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
  const svg = createBarcodeSvg(value, options)
  if (!svg) {
    return null
  }
  return {
    height: Number.parseFloat(svg.getAttribute('height') ?? '0'),
    svg: svg.outerHTML,
    width: Number.parseFloat(svg.getAttribute('width') ?? '0'),
  }
}

function createBarcodeSvg(
  value: string,
  options: BarcodeOptions,
): null | SVGSVGElement {
  if (!value) {
    return null
  }
  try {
    const svgElement = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'svg',
    )
    JsBarcode(svgElement, value, barcodeRenderOptions(options))
    return svgElement
  } catch {
    return null
  }
}

/** 读取 JsBarcode 生成的条纹与文本布局，保留分段码制的静默区和文本对齐。 */
export function layoutBarcode(
  value: string,
  options: BarcodeOptions,
): BarcodeLayout | null {
  const svg = createBarcodeSvg(value, options)
  if (!svg) {
    return null
  }
  const layout: BarcodeLayout = {
    bars: [],
    height: Number.parseFloat(svg.getAttribute('height') ?? '0'),
    labels: [],
    width: Number.parseFloat(svg.getAttribute('width') ?? '0'),
  }
  for (const group of svg.querySelectorAll('g')) {
    const transform = group.getAttribute('transform') ?? ''
    const [left, top] = transform
      .slice('translate('.length, -1)
      .split(',')
      .map(Number)
    for (const rect of group.querySelectorAll('rect')) {
      layout.bars.push({
        height: Number(rect.getAttribute('height')),
        width: Number(rect.getAttribute('width')),
        x: left + Number(rect.getAttribute('x')),
        y: top + Number(rect.getAttribute('y')),
      })
    }
    for (const text of group.querySelectorAll('text')) {
      const anchor = text.getAttribute('text-anchor')
      let align: BarcodeLayout['labels'][number]['align'] = 'center'
      if (anchor === 'start') {
        align = 'left'
      } else if (anchor === 'end') {
        align = 'right'
      }
      layout.labels.push({
        align,
        fontSize: Number(text.getAttribute('font-size')),
        text: text.textContent ?? '',
        x: left + Number(text.getAttribute('x')),
        y: top + Number(text.getAttribute('y')),
      })
    }
  }
  return layout
}

/**
 * 将条形码渲染为预览 Canvas：保持纵横比居中放入目标框。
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

/** 将条纹和可读标签等比绘入目标区域。 */
export async function drawBarcodeLayout(
  draw: PdfDraw,
  layout: BarcodeLayout,
  bounds: Rect,
  options: BarcodeOptions,
): Promise<void> {
  const scale = Math.min(
    bounds.width / layout.width,
    bounds.height / layout.height,
  )
  const left = bounds.x + (bounds.width - layout.width * scale) / 2
  const top = bounds.y + (bounds.height - layout.height * scale) / 2
  draw.rect(bounds.x, bounds.y, bounds.width, bounds.height, {
    fill: options.background,
  })
  const bars = layout.bars.map(({ height, width, x, y }) => {
    return {
      height: height * scale,
      width: width * scale,
      x: left + x * scale,
      y: top + y * scale,
    }
  })
  draw.fillRects(bars, options.lineColor)
  for (const label of layout.labels) {
    await draw.codeLabel({
      align: label.align,
      color: options.lineColor,
      fontSizePt: mmToPt(label.fontSize * scale),
      text: label.text,
      x: left + label.x * scale,
      y: top + label.y * scale,
    })
  }
}
