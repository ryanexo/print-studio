import type { PageLayout } from '../../core/page-layout'
import type { TableProps } from './table-style'

import { mapBindingProps, stripTemplateExpressions } from '../../core/data-context'
import { getPageContentRect } from '../../core/page-layout'
import { buildTableLayout, resolveSummaryValues } from './table-layout'
import { resolveTableMerges } from './table-merges'
import { resolveRowHeightMm } from './table-style'

/** 画布只展示静态样式结构，不使用数据、空值占位或运行时派生内容。 */
export function createTablePreviewProps(props: TableProps): TableProps {
  const preview = mapBindingProps(props, stripTemplateExpressions) as TableProps
  const rows = [preview.columns.map(() => '')]
  // 按示例行裁剪，避免合并单元格跨到仅用于展示容量的空白行。
  const resolvedMerges = resolveTableMerges({
    ...preview,
    resolvedMerges: undefined,
    rows,
    sourceRows: undefined,
  })

  return {
    ...preview,
    blankCells: preview.blankCells?.filter(
      (key) => !key.startsWith('body:') || key.startsWith('body:0:'),
    ),
    cellOverrides:
      preview.cellOverrides &&
      Object.fromEntries(
        Object.entries(preview.cellOverrides).filter(([key]) =>
          key.startsWith('0:'),
        ),
      ),
    columns: preview.columns.map((column) => {
      return { ...column, nullText: '' }
    }),
    heightFill: undefined,
    heightMode: 'auto',
    nullText: '',
    resolvedMerges,
    rowOffset: 0,
    rows,
    sourceRows: undefined,
    summary: {
      ...preview.summary,
      values: resolveSummaryValues(preview, []).map((value, index) => {
        return preview.summary.columns[String(index)]?.type === 'sum'
          ? ''
          : value
      }),
    },
  }
}

/** 使用单行静态预览测量表头、汇总行及第一行的高度。 */
export function measureTablePreview(preview: TableProps, widthMm: number) {
  const layout = buildTableLayout(preview, {
    elementHeightMm: 0,
    elementWidthMm: widthMm,
  })
  return {
    baseHeightMm: layout.heightMm,
    rowHeightMm: resolveRowHeightMm(preview),
  }
}

/** 按空白行估算容量，实际数据可能因换行和合并占用更多高度。 */
export function resolveTablePreviewCapacity(
  { baseHeightMm, rowHeightMm }: ReturnType<typeof measureTablePreview>,
  availableHeightMm: number,
  rowsPerPage: number,
): number {
  const extraRows = Math.floor(
    (availableHeightMm - baseHeightMm + 0.000001) / rowHeightMm,
  )
  return Math.max(1, Math.min(rowsPerPage, 1 + extraRows))
}

/** 元素纵向位置 y 到页面内容区底部的剩余高度（mm）。 */
export function getTableRemainingPageHeight(
  page: PageLayout,
  y: number,
): number {
  const content = getPageContentRect(page)
  return content.y + content.height - y
}

/** 当前配置是否按固定容量展示（auto 高度 + 跨页 + 固定行数 + 空白补行）。 */
export function tableShowsCapacity(props: TableProps): boolean {
  return (
    props.heightMode === 'auto' &&
    props.pagination.crossPage &&
    props.pagination.fillEmptyRows &&
    props.pagination.fixedRows === true
  )
}
