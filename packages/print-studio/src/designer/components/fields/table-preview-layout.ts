import type { TableProps } from '../../../elements/table/table-style'

import { buildTableLayout } from '../../../elements/table/table-layout'

const PREVIEW_PIXELS_PER_MM = 4
const PREVIEW_AVERAGE_COLUMN_WIDTH = 160

/** 按输出列宽分配网格空间，并在视口放不下时保留基础缩放比例。 */
export function resolveTablePreviewLayout(
  widthsMm: readonly number[],
  referenceWidthMm?: number,
) {
  const totalMm = widthsMm.reduce((sum, value) => sum + value, 0) || 1
  const referenceMm = referenceWidthMm ?? totalMm
  return {
    columnRatios: widthsMm.map((value) => value / totalMm),
    minimumWidth: Math.max(
      referenceMm * PREVIEW_PIXELS_PER_MM,
      widthsMm.length * PREVIEW_AVERAGE_COLUMN_WIDTH,
    ),
    pixelsPerMm(renderedWidth: number) {
      return renderedWidth / totalMm
    },
    widthScale: totalMm / referenceMm,
  }
}

/** 将可能重叠的列宽拖柄分配到同一表头内的不同高度。 */
export function resolveTableResizeBands(
  columnWidthsPx: readonly number[],
  handleWidth: number,
  includeLast = false,
): (undefined | { bottom: number; top: number })[] {
  const bands: (undefined | { bottom: number; top: number })[] = []
  const lastHandle = columnWidthsPx.length - (includeLast ? 1 : 2)
  let start = 0
  while (start <= lastHandle) {
    const lastPositions: number[] = [0]
    const lanes = [0]
    let x = 0
    let end = start + 1
    // 相邻边界留有足够间隔时，可与其他分组各自占用表头高度。
    while (end <= lastHandle && columnWidthsPx[end] < handleWidth) {
      x += columnWidthsPx[end]
      const freeLane = lastPositions.findIndex(
        (last) => x - last >= handleWidth,
      )
      const lane = freeLane >= 0 ? freeLane : lastPositions.length
      lastPositions[lane] = x
      lanes.push(lane)
      end++
    }
    const height = 100 / lastPositions.length
    for (const lane of lanes) {
      bands.push(
        lastPositions.length === 1
          ? undefined
          : {
              bottom: 100 - (lane + 1) * height,
              top: lane * height,
            },
      )
    }
    start = end
  }
  return bands
}

/** 构造结构网格的只读表体：动态模式固定两行，列宽模式保留输出合并。 */
export function buildTablePreviewRows(
  table: TableProps,
  elementWidthMm: number,
  widthOnly: boolean,
) {
  let layoutProps = table
  const rows = table.rows.slice(0, widthOnly ? 3 : 2)
  if (!widthOnly) {
    while (rows.length < 2) {
      rows.push(
        table.columns.map((column) =>
          column.rowNumber ? String(rows.length + 1) : '',
        ),
      )
    }
    layoutProps = {
      ...table,
      columns: table.columns.map((column) => {
        return { ...column, mergeSame: false }
      }),
      mergeRules: [],
      merges: [],
    }
  }
  return buildTableLayout(
    {
      ...layoutProps,
      headerVisible: false,
      summary: { ...layoutProps.summary, enabled: false },
    },
    { elementHeightMm: 40, elementWidthMm, rows },
  ).rows
}
