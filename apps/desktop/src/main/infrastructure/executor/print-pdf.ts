import type { PrintSettings } from '@printstack/print-client/contracts'
import type { PDFPage } from 'pdf-lib'

import { selectPrintPages } from '@printstack/print-client/contracts'
import { degrees, PageSizes, PDFDocument } from 'pdf-lib'

import {
  PrintPageSelectionError,
  PrintPreparationError,
} from '../../core/queue'
import { preparePrintAnnotations } from './print-pdf-annotations'

/** PDF 和物理纸张共用的点尺寸（72 点等于 1 英寸）。 */
export interface SheetSize {
  height: number
  width: number
}

/** 完成页选择和缩放的打印产物。 */
export interface PrintPdf {
  bytes: Uint8Array
  pages: number
  sheet: SheetSize
}

const POINTS_PER_MM = 72 / 25.4
const MARGIN = 5 * POINTS_PER_MM
const MIN_SHEET_POINTS = 10 * POINTS_PER_MM
const MAX_SHEET_POINTS = 2000 * POINTS_PER_MM

/** 返回指定纸型的尺寸；未指定时由调用方沿用源页面。 */
function namedSheet(settings: PrintSettings): SheetSize | undefined {
  if (!settings.paperName) {
    return undefined
  }
  const [width, height] = PageSizes[settings.paperName]
  return { height, width }
}

/** 按指定方向排列纸张宽高，不旋转页面内容。 */
function orientSheet(
  { height, width }: SheetSize,
  orientation: NonNullable<PrintSettings['orientation']>,
): SheetSize {
  const short = Math.min(height, width)
  const long = Math.max(height, width)
  return orientation === 'landscape'
    ? { height: short, width: long }
    : { height: long, width: short }
}

/** 计算页面在纸张上的比例；适合和缩小模式均保留 5 mm 边距。 */
function pageScale(
  source: SheetSize,
  sheet: SheetSize,
  scaling: NonNullable<PrintSettings['scaling']>,
): number {
  switch (scaling.mode) {
    case 'actual':
      return 1
    case 'custom':
      return scaling.percent / 100
    case 'fit':
    case 'shrink': {
      const fit = Math.min(
        (sheet.width - 2 * MARGIN) / source.width,
        (sheet.height - 2 * MARGIN) / source.height,
      )
      if (fit <= 0) {
        throw new PrintPreparationError(
          'Paper is too small for the print margins',
        )
      }
      return scaling.mode === 'shrink' ? Math.min(1, fit) : fit
    }
  }
}

/** 读取 PDF 可见区域以及旋转后在纸面上的尺寸。 */
function describePage(page: PDFPage) {
  const box = page.getCropBox()
  const rotation = ((page.getRotation().angle % 360) + 360) % 360
  const quarterTurn = rotation === 90 || rotation === 270
  return {
    box,
    rotation,
    size: quarterTurn
      ? { height: box.width, width: box.height }
      : { height: box.height, width: box.width },
  }
}

/** 将 PDF 页面按可见区域居中画入目标纸张，超出纸面时裁切。 */
async function placePage(
  output: PDFDocument,
  source: PDFPage,
  sheet: SheetSize,
  scaling: NonNullable<PrintSettings['scaling']>,
): Promise<void> {
  const { box, rotation, size } = describePage(source)
  const scale = pageScale(size, sheet, scaling)

  const target = output.addPage([sheet.width, sheet.height])
  // 空 PDF 页可能没有 Contents，不应在嵌入时丢失该页。
  if (!source.node.Contents()) {
    return
  }
  const embedded = await output.embedPage(source, {
    bottom: box.y,
    left: box.x,
    right: box.x + box.width,
    top: box.y + box.height,
  })
  const width = size.width * scale
  const height = size.height * scale
  let x = (sheet.width - width) / 2
  let y = (sheet.height - height) / 2
  if (rotation === 180 || rotation === 270) {
    x += width
  }
  if (rotation === 90 || rotation === 180) {
    y += height
  }
  target.drawPage(embedded, {
    rotate: degrees(-rotation),
    x,
    xScale: scale,
    y,
    yScale: scale,
  })
}

/** 按实际渲染页序筛选 PDF，并生成预览和提交使用的同一份版面。 */
export async function composePrintPdf(
  bytes: Uint8Array,
  settings: PrintSettings,
  maxPages: number,
): Promise<PrintPdf> {
  const source = await PDFDocument.load(bytes, { updateMetadata: false })
  if (source.getPageCount() > maxPages) {
    throw new PrintPreparationError('Rendered document exceeds the page limit')
  }
  let pages: number[]
  try {
    pages = selectPrintPages(source.getPageCount(), settings)
  } catch (cause) {
    throw new PrintPageSelectionError(
      'Page selection is empty or exceeds the document pages',
      { cause },
    )
  }

  const output = await PDFDocument.create()
  const paper = namedSheet(settings)
  const scaling = settings.scaling ?? { mode: 'actual' }
  let sheet: SheetSize | undefined
  for (const number of pages) {
    const page = source.getPage(number - 1)
    preparePrintAnnotations(page, number)
    const { size } = describePage(page)
    const targetSize = paper ?? size
    const orientation =
      settings.orientation ??
      (targetSize.width > targetSize.height ? 'landscape' : 'portrait')
    const target = orientSheet(targetSize, orientation)
    const validSize = [target.height, target.width].every(
      (dimension) =>
        Number.isFinite(dimension) &&
        dimension >= MIN_SHEET_POINTS &&
        dimension <= MAX_SHEET_POINTS,
    )
    if (!validSize) {
      throw new PrintPreparationError('Unsupported print paper size')
    }
    if (
      sheet &&
      (sheet.height !== target.height || sheet.width !== target.width)
    ) {
      throw new PrintPreparationError(
        'Select a common paper size and orientation for mixed pages',
      )
    }
    sheet = target
    await placePage(output, page, sheet, scaling)
  }
  if (!sheet) {
    throw new PrintPreparationError('Print document contains no pages')
  }
  return { bytes: await output.save(), pages: pages.length, sheet }
}
