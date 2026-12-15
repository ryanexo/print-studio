import type { Rect } from '../../core/geometry'
import type { PaddingMm } from '../../core/render/padding'
import type { TableLayout, TableLayoutCell } from './table-layout'
import type { TableMediaDisplay } from './table-style'

import { paddingSides } from '../../core/render/padding'
import { isVisibleColor, mediaHeightMm } from './table-style'

function cumulativePositions(start: number, sizes: number[]): number[] {
  const positions = [start]
  for (const size of sizes) {
    positions.push(positions[positions.length - 1] + size)
  }
  return positions
}

/** 用行高、列宽及合并跨度解析单元格的物理边界。 */
export function createCellRect(
  layout: TableLayout,
  origin: { x: number; y: number },
) {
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

/** 折叠边框由相邻单元格分担；测量和输出使用相同的净内容框。 */
export function mediaInsets(cell: TableLayoutCell, padding: PaddingMm) {
  const sides = paddingSides(padding)
  function inset(side: keyof TableLayoutCell['edges']): number {
    const edge = cell.edges[side]
    return (
      sides[side] +
      (edge && edge.width > 0 && isVisibleColor(edge.color)
        ? Math.max(0.1, edge.width) / 2
        : 0)
    )
  }
  return {
    bottom: inset('bottom'),
    left: inset('left'),
    right: inset('right'),
    top: inset('top'),
  }
}

/** 先确定期望框，再等比缩入单元格净空间。图片填充方式只影响框内绘制。 */
export function fitTableMedia(
  display: TableMediaDisplay,
  availableWidth: number,
  availableHeight = Infinity,
) {
  const height = mediaHeightMm(display)
  if (availableWidth <= 0 || availableHeight <= 0) {
    return { height: 0, width: 0 }
  }
  let width: number
  if (display.type === 'qrcode') {
    width = height
  } else if (
    display.type === 'image' &&
    display.widthMm &&
    Number.isFinite(display.widthMm) &&
    display.widthMm > 0
  ) {
    width = display.widthMm
  } else {
    // 随列宽的框没有固定长宽比；图片或条纹在框内按自己的比例绘制。
    return { height: Math.min(height, availableHeight), width: availableWidth }
  }
  const scale = Math.min(1, availableWidth / width, availableHeight / height)
  return { height: height * scale, width: width * scale }
}
