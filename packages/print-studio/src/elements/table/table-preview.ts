import type { PageLayout } from '../../core/page-layout'
import type { TableProps } from './table-style'

import {
  mapBindingProps,
  stripTemplateExpressions,
} from '../../core/data-context'
import { getPageContentRect } from '../../core/page-layout'
import { buildTableLayout, resolveSummaryValues } from './table-layout'
import { resolveTableMerges } from './table-merges'
import { resolveRowHeightMm } from './table-style'

/** 按自然行高展示模板中的静态单元格和样式，忽略绑定表达式及输出派生状态。 */
export function createStaticTableContentPreviewProps(
  props: TableProps,
): TableProps {
  const preview = mapBindingProps(props, stripTemplateExpressions) as TableProps
  return {
    ...preview,
    blankCells: undefined,
    heightFill: undefined,
    heightMode: 'auto',
    resolvedMerges: undefined,
    rowOffset: 0,
    sourceRows: undefined,
    summary: { ...preview.summary, values: undefined },
  }
}

/** 为动态表格的画布展示和定界框测量生成一行空白的设计结构。 */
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

/** 测量画布表格的完整高度及用于容量估算的基础行高。 */
export function measureTablePreview(preview: TableProps, widthMm: number) {
  const layout = buildTableLayout(preview, {
    elementHeightMm: 0,
    elementWidthMm: widthMm,
  })
  return {
    baseHeightMm: layout.heightMm,
    rowHeightMm: preview.columns.some((column) => column.display)
      ? (layout.rows.find((row) => row.kind === 'body')?.heightMm ??
        resolveRowHeightMm(preview))
      : resolveRowHeightMm(preview),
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
