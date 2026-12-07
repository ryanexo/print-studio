import type { TableProps } from '../../../elements/table/table-style'

import { buildTableLayout } from '../../../elements/table/table-layout'

export const MINIMUM_PREVIEW_COLUMN_WIDTH = 80
const DEFAULT_PREVIEW_COLUMN_WIDTH = 120

/** 每列预留操作空间，其余空间按实际列宽分配；总宽度不依赖最窄列。 */
export function resolveTablePreviewLayout(widthsMm: readonly number[]) {
  const totalMm = widthsMm.reduce((sum, value) => sum + value, 0) || 1
  const reservedWidth = widthsMm.length * MINIMUM_PREVIEW_COLUMN_WIDTH
  return {
    columnRatios: widthsMm.map((value) => value / totalMm),
    minimumWidth: Math.max(280, widthsMm.length * DEFAULT_PREVIEW_COLUMN_WIDTH),
    pixelsPerMm(renderedWidth: number) {
      return (renderedWidth - reservedWidth) / totalMm
    },
    reservedWidth,
  }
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
