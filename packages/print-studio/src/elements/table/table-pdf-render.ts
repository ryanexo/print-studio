import type { PdfElementContext } from '@/core/element-registry'
import type { Rect } from '@/core/geometry'
import type { PdfDraw } from '@/core/render/pdf-draw'

import { renderUnit } from '@/core/render/render-unit'

import type { TableLayout, TableLayoutCell } from './table-layout'
import type { TableBorderStyle, TableProps } from './table-style'

import { resolveTableCellStyle } from './table-cell-style'
import { buildTableLayout } from './table-layout'
import {
  isVisibleColor,
  lineDashPatternMm,
  TABLE_LINE_HEIGHT,
} from './table-style'
import { reportTableCellFailure } from './table-warning'

function cumulativePositions(start: number, sizes: number[]): number[] {
  const positions = [start]
  for (const size of sizes) {
    positions.push(positions[positions.length - 1] + size)
  }
  return positions
}

function createCellRect(layout: TableLayout, origin: { x: number; y: number }) {
  const columns = cumulativePositions(origin.x, layout.colWidthsMm)
  const rows = cumulativePositions(
    origin.y,
    layout.rows.map((row) => row.heightMm),
  )

  return function cellRect(cell: TableLayoutCell): Rect {
    return {
      height: rows[cell.row + cell.rowSpan] - rows[cell.row],
      width: columns[cell.col + cell.colSpan] - columns[cell.col],
      x: columns[cell.col],
      y: rows[cell.row],
    }
  }
}

function createEdgeDrawer(draw: PdfDraw) {
  const drawn = new Set<string>()

  return function drawEdge(
    key: string,
    style: null | TableBorderStyle,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ): void {
    if (
      !style ||
      style.width <= 0 ||
      !isVisibleColor(style.color) ||
      drawn.has(key)
    ) {
      return
    }
    drawn.add(key)
    draw.line(startX, startY, endX, endY, {
      color: style.color,
      dashMm: lineDashPatternMm(style.style),
      widthMm: style.width,
    })
  }
}

function drawCellEdges(
  drawEdge: ReturnType<typeof createEdgeDrawer>,
  cell: TableLayoutCell,
  rect: Rect,
): void {
  const colEnd = cell.col + cell.colSpan
  const rowEnd = cell.row + cell.rowSpan
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  drawEdge(
    `h:${cell.row}:${cell.col}-${colEnd}`,
    cell.edges.top,
    rect.x,
    rect.y,
    right,
    rect.y,
  )
  drawEdge(
    `h:${rowEnd}:${cell.col}-${colEnd}`,
    cell.edges.bottom,
    rect.x,
    bottom,
    right,
    bottom,
  )
  drawEdge(
    `v:${cell.col}:${cell.row}-${rowEnd}`,
    cell.edges.left,
    rect.x,
    rect.y,
    rect.x,
    bottom,
  )
  drawEdge(
    `v:${colEnd}:${cell.row}-${rowEnd}`,
    cell.edges.right,
    right,
    rect.y,
    right,
    bottom,
  )
}

/**
 * 在 jsPDF 上绘制表格：按布局求值结果依次绘制表格背景、单元格背景、
 * 四边边框（共边只画一次）与文本，坐标为页面毫米坐标。
 */
export function renderTablePdf(
  ctx: PdfElementContext,
  props: TableProps,
): void {
  const { draw, node } = ctx
  const layout = buildTableLayout(props, {
    elementHeightMm: node.height,
    elementWidthMm: node.width,
    onWarning: ctx.onWarning,
  })
  if (isVisibleColor(props.background)) {
    draw.rect(node.x, node.y, layout.widthMm, layout.heightMm, {
      fill: props.background,
    })
  }
  const cellRect = createCellRect(layout, node)
  const cells = layout.rows.flatMap((row) => row.cells)
  const drawEdge = createEdgeDrawer(draw)

  for (const cell of cells) {
    const { background } = resolveTableCellStyle(props, cell)
    if (isVisibleColor(background)) {
      const rect = cellRect(cell)
      draw.rect(rect.x, rect.y, rect.width, rect.height, { fill: background })
    }
  }
  for (const cell of cells) {
    drawCellEdges(drawEdge, cell, cellRect(cell))
  }
  for (const cell of cells) {
    if (!cell.text) {
      continue
    }
    renderUnit(
      () => {
        const style = resolveTableCellStyle(props, cell)
        draw.text({
          ...cellRect(cell),
          align: style.align,
          color: style.color,
          fontFamily: style.fontFamily,
          fontSizePt: style.fontSizePt,
          fontWeight: style.bold ? '700' : '400',
          letterSpacingPt: 0,
          lineHeight: TABLE_LINE_HEIGHT,
          paddingMm: style.paddingMm,
          singleLine: !style.wrap,
          text: cell.text,
          verticalAlign: style.vAlign,
        })
      },
      (error) => reportTableCellFailure(cell, error, ctx.onWarning),
      () => undefined,
    )
  }
}
