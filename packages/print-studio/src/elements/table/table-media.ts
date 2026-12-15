import type { PdfElementContext } from '../../core/element-registry'
import type { Rect } from '../../core/geometry'
import type { ResolvedTableCellStyle } from './table-cell-style'
import type { TableLayoutCell, TableLayoutOptions } from './table-layout'
import type { TableMediaDisplay } from './table-style'

import { scopedWarning } from '../../core/data-context'
import { drawBarcodeLayout, renderBarcodeSvg } from '../../core/render/barcode'
import { escapeHtml } from '../../core/render/html'
import {
  drawFittedImage,
  imageToDataUrl,
  loadImageElement,
} from '../../core/render/image'
import { layoutQrCode, qrModuleRuns } from '../../core/render/qrcode'
import { trans } from '../../locales/runtime'
import {
  drawQrDecoration,
  prepareBarcode,
  qrOptions,
} from '../shared/media-appearance'
import { fitTableMedia, mediaInsets } from './table-geometry'
import { minModuleMm } from './table-style'
import { tableCellKey } from './table-warning'

type CellMedia = NonNullable<TableLayoutCell['media']>

/** 表格负责排版；媒体适配器只在最终内容框内输出，不参与测量或分页。 */
interface MediaRenderer {
  html(
    media: CellMedia,
    rect: Rect,
    onWarning?: (message: string) => void,
  ): string
  pdf(
    ctx: PdfElementContext,
    media: CellMedia,
    rect: Rect,
    onWarning?: (message: string) => void,
  ): Promise<void> | void
}

function checkModule(display: TableMediaDisplay, sizeMm: number): void {
  const min = minModuleMm(display)
  if (sizeMm + 0.000001 < min) {
    throw new Error(trans('elements.tableElement.moduleTooSmall', { min }))
  }
}

/** 表格保留最小码元硬限制；其余物理尺寸风险只提示。 */
function cellBarcode(
  { display, value }: CellMedia,
  rect: Rect,
  onWarning?: (message: string) => void,
) {
  const { layout, options } = prepareBarcode(display, rect, value)
  if (!layout) {
    throw new Error(trans('elements.barcodeElement.invalidBarcode'))
  }
  checkModule(display, layout.moduleMm)
  for (const warning of layout.warnings) {
    onWarning?.(warning)
  }
  return { layout, options }
}

function imageFit(display: TableMediaDisplay) {
  return display.fit === 'cover' || display.fit === 'fill'
    ? display.fit
    : 'contain'
}

const renderers: Record<TableMediaDisplay['type'], MediaRenderer> = {
  barcode: {
    html(media, rect, onWarning) {
      const { layout, options } = cellBarcode(media, rect, onWarning)
      return renderBarcodeSvg(layout, options)
    },
    async pdf(ctx, media, rect, onWarning) {
      const { layout, options } = cellBarcode(media, rect, onWarning)
      await drawBarcodeLayout(ctx.draw, layout, rect, options)
    },
  },
  image: {
    html({ display, value }) {
      return `<img src="${escapeHtml(value)}" alt="" style="display:block;width:100%;height:100%;object-fit:${imageFit(display)}" />`
    },
    async pdf(ctx, { display, value }, rect) {
      const data = await imageToDataUrl(
        value,
        ctx.signal,
        ctx.imageLoadTimeoutMs,
      )
      if (!data) {
        throw new Error(trans('core.image.loadFailedHint'))
      }
      const image = await loadImageElement(
        data,
        ctx.signal,
        ctx.imageLoadTimeoutMs,
      )
      await drawFittedImage(
        ctx.draw,
        data,
        { height: image.naturalHeight, width: image.naturalWidth },
        rect,
        imageFit(display),
      )
    },
  },
  qrcode: {
    html({ display, value }, rect) {
      const modules = qrModuleRuns(qrOptions(display, value))
      if (!modules) {
        throw new Error(trans('elements.qrcodeElement.invalidContent'))
      }
      checkModule(display, rect.width / modules.size)
      const path = modules.runs
        .map((r) => `M${r.x} ${r.y}h${r.width}v${r.height}h-${r.width}z`)
        .join('')
      const { background, color } = qrOptions(display, value)
      const border =
        (Math.max(0, Math.min(rect.width, Number(display.borderWidth) || 0)) *
          modules.size) /
        rect.width
      const edge =
        border && display.borderColor
          ? `<rect x="${border / 2}" y="${border / 2}" width="${modules.size - border}" height="${modules.size - border}" fill="none" stroke="${escapeHtml(display.borderColor)}" stroke-width="${border}"/>`
          : ''
      const logoSize = Math.min(
        30,
        Math.max(10, Number(display.logoSize) || 20),
      )
      const logo = display.logo
        ? `<img src="${escapeHtml(display.logo)}" alt="" style="position:absolute;left:${(100 - logoSize) / 2}%;top:${(100 - logoSize) / 2}%;width:${logoSize}%;height:${logoSize}%;object-fit:contain"/>`
        : ''
      const backing = logo
        ? `<rect x="${(100 - logoSize) / 2}%" y="${(100 - logoSize) / 2}%" width="${logoSize}%" height="${logoSize}%" fill="${escapeHtml(background)}"/>`
        : ''
      return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${modules.size} ${modules.size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${escapeHtml(background)}"/><path fill="${escapeHtml(color)}" d="${path}"/>${edge}${backing}</svg>${logo}`
    },
    async pdf(ctx, { display, value }, rect) {
      const modules = layoutQrCode(qrOptions(display, value), rect)
      if (!modules) {
        throw new Error(trans('elements.qrcodeElement.invalidContent'))
      }
      checkModule(display, modules[0].height)
      ctx.draw.rect(rect.x, rect.y, rect.width, rect.height, {
        fill: display.background ?? '#ffffff',
      })
      ctx.draw.fillRects(modules, display.color ?? '#111111')
      await drawQrDecoration(ctx, display, rect)
    },
  },
}

/** 按可见的单元格净区域计算对齐位置，包括跨页后的局部合并框。 */
function mediaRect(
  cell: TableLayoutCell,
  display: TableMediaDisplay,
  rect: Rect,
  style: ResolvedTableCellStyle,
  bounds: { bottom: number; right: number },
): Rect {
  const inset = mediaInsets(cell, style.paddingMm)
  const w =
    Math.min(bounds.right - rect.x, rect.width) - inset.left - inset.right
  const h =
    Math.min(bounds.bottom - rect.y, rect.height) - inset.top - inset.bottom
  const { height, width } = fitTableMedia(display, w, h)
  let x = rect.x + inset.left
  let y = rect.y + inset.top
  if (style.align === 'center') {
    x += (w - width) / 2
  } else if (style.align === 'right') {
    x += w - width
  }
  if (style.vAlign === 'middle') {
    y += (h - height) / 2
  } else if (style.vAlign === 'bottom') {
    y += h - height
  }
  return { height, width, x, y }
}

function cellWarning(
  cell: TableLayoutCell,
  onWarning?: (message: string) => void,
) {
  return (message: string) =>
    onWarning?.(scopedWarning(tableCellKey(cell), message))
}

/** 测量阶段仅占位；最终输出按同一个毫米内容框绘制，不再次撑开行高。 */
export function tableMediaHtml(
  cell: TableLayoutCell,
  media: CellMedia,
  box: Rect,
  style: ResolvedTableCellStyle,
  pxPerMm: number,
  measure: boolean,
  options: TableLayoutOptions,
): string {
  if (measure || !media.value) {
    return ''
  }
  const rect = mediaRect(cell, media.display, box, style, {
    bottom: options.elementHeightMm,
    right: options.elementWidthMm,
  })
  if (rect.width <= 0 || rect.height <= 0) {
    throw new Error(trans('elements.tableElement.mediaDoesNotFit'))
  }
  const content = renderers[media.display.type].html(
    media,
    rect,
    cellWarning(cell, options.onWarning),
  )
  const inset = mediaInsets(cell, 0)
  return `<div style="position:absolute;left:${(rect.x - box.x - inset.left) * pxPerMm}px;top:${(rect.y - box.y - inset.top) * pxPerMm}px;height:${rect.height * pxPerMm}px;width:${rect.width * pxPerMm}px;line-height:0;overflow:hidden">${content}</div>`
}

/** PDF 与 HTML 使用相同的内容框与空间不足判断。 */
export async function drawTableMedia(
  ctx: PdfElementContext,
  cell: TableLayoutCell,
  media: CellMedia,
  box: Rect,
  style: ResolvedTableCellStyle,
): Promise<void> {
  if (!media.value) {
    return
  }
  const rect = mediaRect(cell, media.display, box, style, {
    bottom: ctx.node.y + ctx.node.height,
    right: ctx.node.x + ctx.node.width,
  })
  if (rect.width <= 0 || rect.height <= 0) {
    throw new Error(trans('elements.tableElement.mediaDoesNotFit'))
  }
  await renderers[media.display.type].pdf(
    ctx,
    media,
    rect,
    cellWarning(cell, ctx.onWarning),
  )
}
