import type { PrintSettings } from '@printstack/bridge'

import { selectPrintPages } from '@printstack/bridge'
import { PageSizes } from 'pdf-lib'

/** HTML 排版后的纸张尺寸，单位为 PDF 点。 */
export interface PrintSheetSize {
  height: number
  width: number
}

/** HTML 排版结果，供屏幕预览和系统打印共用。 */
export interface PrintHtmlLayout {
  content: string
  pages: number
  sheet: PrintSheetSize
}

/** 选择的页码不属于已渲染的文档。 */
export class PrintHtmlPageSelectionError extends Error {}

/** 解析后的页面总数超出上限；页码筛选尚未生效。 */
export class PrintHtmlPageLimitError extends Error {
  constructor(
    readonly pages: number,
    readonly maxPages: number,
  ) {
    super('Rendered document exceeds the page limit')
  }
}

const POINTS_PER_MM = 72 / 25.4
const MARGIN = 5 * POINTS_PER_MM

/** 读取模板 HTML 中以毫米标注的页面尺寸。 */
function pageSize(page: HTMLElement): PrintSheetSize {
  const dimensions = [page.style.width, page.style.height].map((value) => {
    const match = /^(\d+(?:\.\d+)?)mm$/u.exec(value)
    return match ? Number(match[1]) * POINTS_PER_MM : NaN
  })
  const [width, height] = dimensions
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 10 * POINTS_PER_MM ||
    height < 10 * POINTS_PER_MM ||
    width > 2000 * POINTS_PER_MM ||
    height > 2000 * POINTS_PER_MM
  ) {
    throw new Error('Unsupported print page size')
  }
  return { height, width }
}

/** 计算应用纸张和方向后的目标尺寸。 */
function targetSize(
  source: PrintSheetSize,
  settings: PrintSettings,
): PrintSheetSize {
  let width = source.width
  let height = source.height
  if (settings.paperName) {
    const [paperWidth, paperHeight] = PageSizes[settings.paperName]
    width = paperWidth
    height = paperHeight
  }
  if (settings.orientation) {
    const shortSide = Math.min(width, height)
    const longSide = Math.max(width, height)
    if (settings.orientation === 'landscape') {
      return { height: shortSide, width: longSide }
    }
    return { height: longSide, width: shortSide }
  }
  return { height, width }
}

/** 计算模板页面在目标纸张中的缩放比例。 */
function pageScale(
  source: PrintSheetSize,
  sheet: PrintSheetSize,
  scaling: NonNullable<PrintSettings['scaling']>,
): number {
  if (scaling.mode === 'actual') {
    return 1
  }
  if (scaling.mode === 'custom') {
    return scaling.percent / 100
  }
  const fit = Math.min(
    (sheet.width - 2 * MARGIN) / source.width,
    (sheet.height - 2 * MARGIN) / source.height,
  )
  if (fit <= 0) {
    throw new Error('Paper is too small for the print margins')
  }
  return scaling.mode === 'shrink' ? Math.min(1, fit) : fit
}

/** 将模板生成的页面排到纸张上，保留 HTML 元素和矢量内容。 */
export function composePrintHtml(
  document: Document,
  settings: PrintSettings,
  maxPages: number,
): PrintHtmlLayout {
  const sourcePages = Array.from(
    document.body.querySelectorAll<HTMLElement>(':scope > [data-print-page]'),
  )
  if (sourcePages.length > maxPages) {
    throw new PrintHtmlPageLimitError(sourcePages.length, maxPages)
  }
  if (sourcePages.length === 0) {
    throw new Error('Rendered document has an invalid page count')
  }
  let selected: number[]
  try {
    selected = selectPrintPages(sourcePages.length, settings)
  } catch (cause) {
    throw new PrintHtmlPageSelectionError('Invalid print page selection', {
      cause,
    })
  }

  const sheets: HTMLElement[] = []
  let sheet: PrintSheetSize | undefined
  for (const number of selected) {
    const page = sourcePages[number - 1]
    const source = pageSize(page)
    const target = targetSize(source, settings)
    if (
      sheet &&
      (Math.abs(sheet.width - target.width) > 0.01 ||
        Math.abs(sheet.height - target.height) > 0.01)
    ) {
      throw new Error(
        'Select a common paper size and orientation for mixed pages',
      )
    }
    sheet = target
    const scale = pageScale(
      source,
      target,
      settings.scaling ?? { mode: 'actual' },
    )
    const wrapper = document.createElement('div')
    wrapper.dataset.printSheet = String(sheets.length + 1)
    page.style.page = 'auto'
    page.style.position = 'absolute'
    page.style.left = `${(target.width - source.width * scale) / 2}pt`
    page.style.top = `${(target.height - source.height * scale) / 2}pt`
    page.style.margin = '0'
    page.style.boxShadow = 'none'
    page.style.breakAfter = 'auto'
    page.style.transformOrigin = 'top left'
    page.style.transform = `scale(${scale})`
    wrapper.append(page)
    sheets.push(wrapper)
  }
  if (!sheet) {
    throw new PrintHtmlPageSelectionError('Print page selection is empty')
  }
  document.body.replaceChildren(...sheets)
  const style = document.createElement('style')
  style.textContent = `
    @page printOutput { size: ${sheet.width}pt ${sheet.height}pt; margin: 0; }
    @page { size: ${sheet.width}pt ${sheet.height}pt; margin: 0; }
    html, body { margin: 0 !important; padding: 0 !important; background: white !important; }
    [data-print-sheet] { position: relative; width: ${sheet.width}pt; height: ${sheet.height}pt; overflow: hidden; page: printOutput; break-after: page; page-break-after: always; background: white; }
    [data-print-sheet]:last-child { break-after: auto; page-break-after: auto; }
  `
  document.head.append(style)
  return {
    content: `<!doctype html>${document.documentElement.outerHTML}`,
    pages: sheets.length,
    sheet,
  }
}
