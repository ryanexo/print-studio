import type { Rect } from '../geometry'
import type { BarcodeLayout, BarcodeOptions } from './barcode-layout'
import type { PdfDraw } from './pdf-draw'

import { mmToPt, PX_PER_MM } from '../units'
import { escapeHtml } from './html'

export { type BarcodeOptions, layoutBarcode } from './barcode-layout'

/**
 * 低分辨率下按数字分配整像素：先取每段黑白游程的整数部分，余量按小数部分降序分配。
 * 每个数字的起止边界独立对齐，舍入误差不会累积到下一个数字。
 */
function pixelRuns(data: string, pixels: number) {
  const runs = Array.from(data.matchAll(/0+|1+/g), (match) => {
    const exact = (match[0].length * pixels) / data.length
    return {
      black: match[0][0] === '1',
      fraction: exact % 1,
      width: Math.floor(exact),
    }
  })
  const remainder = pixels - runs.reduce((sum, run) => sum + run.width, 0)
  const priority = [...runs].sort((a, b) => b.fraction - a.fraction)
  for (let index = 0; index < remainder; index++) {
    priority[index].width++
  }
  return runs
}

/** 窄条仅在每个码元可分配一至两个设备像素时启用屏幕投影。 */
function pixelGrid(layout: BarcodeLayout, pixelsPerMm: number) {
  const modulePx = layout.maxModuleMm * pixelsPerMm
  if (modulePx >= 1 && modulePx < 2) {
    return layout.grid
  }
}

/** 将每个数字分配到相邻的整像素边界，返回毫米坐标。 */
function digitBars(
  { data, height, x, y }: BarcodeLayout['segments'][number],
  moduleMm: number,
  digitModules: number,
  pixelsPerMm: number,
): Rect[] {
  const bars: Rect[] = []
  let start = Math.round(x * pixelsPerMm)
  for (let index = 0; index < data.length; index += digitModules) {
    const end = Math.round(
      (x + (index + digitModules) * moduleMm) * pixelsPerMm,
    )
    const digit = data.slice(index, index + digitModules)
    for (const run of pixelRuns(digit, end - start)) {
      if (run.black) {
        bars.push({
          height,
          width: run.width / pixelsPerMm,
          x: start / pixelsPerMm,
          y,
        })
      }
      start += run.width
    }
  }
  return bars
}

/**
 * 单段条形码以 1 或 1.5 像素为统一节距居中。按绝对码元序号取整，
 * 让相邻黑条和白空共用边界，每两个码元固定占用 2 或 3 个像素。
 */
function uniformBars(layout: BarcodeLayout, pixelsPerMm: number): Rect[] {
  const { data, height, y } = layout.segments[0]
  const pitch = layout.maxModuleMm * pixelsPerMm >= 1.5 ? 1.5 : 1
  const left = Math.round(
    (layout.width * pixelsPerMm - data.length * pitch) / 2,
  )
  return Array.from(data.matchAll(/1+/g), (run) => {
    const start = Math.floor(run.index * pitch)
    const end = Math.floor((run.index + run[0].length) * pitch)
    return {
      height,
      width: (end - start) / pixelsPerMm,
      x: (left + start) / pixelsPerMm,
      y,
    }
  })
}

/** 提取连续黑条；打印和 PDF 省略屏幕密度，保留原始毫米坐标。 */
export function barcodeBars(layout: BarcodeLayout, pixelsPerMm = 0): Rect[] {
  const { moduleMm, segments } = layout
  const grid = pixelGrid(layout, pixelsPerMm)
  if (grid?.kind === 'uniform' && segments.length === 1) {
    return uniformBars(layout, pixelsPerMm)
  }
  return segments.flatMap((segment) => {
    const { data, height, x, y } = segment
    if (grid?.kind === 'digits' && data.length % grid.digitModules === 0) {
      return digitBars(segment, moduleMm, grid.digitModules, pixelsPerMm)
    }
    return Array.from(data.matchAll(/1+/g), (run) => {
      return {
        height,
        width: run[0].length * moduleMm,
        x: x + run.index * moduleMm,
        y,
      }
    })
  })
}

function barPath(layout: BarcodeLayout, pixelsPerMm?: number): string {
  return barcodeBars(layout, pixelsPerMm)
    .map(
      (bar) => `M${bar.x} ${bar.y}h${bar.width}v${bar.height}h-${bar.width}Z`,
    )
    .join('')
}

/** HTML 保留原始打印路径，仅在普通密度屏幕 1:1 显示时使用整像素副本。 */
function htmlBars(layout: BarcodeLayout): string {
  const path = barPath(layout)
  if (!pixelGrid(layout, PX_PER_MM)) {
    return `<path d="${path}"/>`
  }
  return `<path d="${path}" style="display:var(--print-vector-display,inline)"/><path d="${barPath(layout, PX_PER_MM)}" style="display:var(--print-pixel-display,none)"/>`
}

/** 画布与 HTML 共用矢量条纹；码下文字独立保留抗锯齿。 */
export function renderBarcodeSvg(
  layout: BarcodeLayout,
  options: BarcodeOptions,
  pixelsPerMm?: number,
): string {
  const { fontSize, height, labels, width } = layout
  const bars =
    pixelsPerMm === undefined
      ? htmlBars(layout)
      : `<path d="${barPath(layout, pixelsPerMm)}"/>`
  const text = labels
    .map(
      (label) =>
        `<text x="${label.x}" y="${label.y}">${escapeHtml(label.text)}</text>`,
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" style="display:block" viewBox="0 0 ${width} ${height}" fill="${escapeHtml(options.lineColor)}"><rect width="100%" height="100%" fill="${escapeHtml(options.background)}"/><g shape-rendering="crispEdges">${bars}</g><g font-family="monospace" font-weight="bold" font-size="${fontSize}" text-anchor="middle" style="white-space:pre">${text}</g></svg>`
}

/** 按毫米布局直接写入 PDF 原生条纹和文字，平移到元素或表格内容框。 */
export async function drawBarcodeLayout(
  draw: PdfDraw,
  layout: BarcodeLayout,
  bounds: Rect,
  options: BarcodeOptions,
): Promise<void> {
  draw.rect(bounds.x, bounds.y, bounds.width, bounds.height, {
    fill: options.background,
  })
  const bars = barcodeBars(layout).map(({ height, width, x, y }) => {
    return { height, width, x: bounds.x + x, y: bounds.y + y }
  })
  draw.fillRects(bars, options.lineColor)
  for (const label of layout.labels) {
    await draw.codeLabel({
      align: 'center',
      color: options.lineColor,
      fontSizePt: mmToPt(layout.fontSize),
      text: label.text,
      x: bounds.x + label.x,
      y: bounds.y + label.y,
    })
  }
}
