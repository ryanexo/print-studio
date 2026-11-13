import { mapBindingProps, stripTemplateExpressions } from '@/core/data-context'

import type { TableProps } from './table-style'

import { resolveSummaryValues } from './table-layout'

/** 画布只展示静态样式结构，不使用数据、空值占位或运行时派生内容。 */
export function createTablePreviewProps(props: TableProps): TableProps {
  const preview = mapBindingProps(props, stripTemplateExpressions) as TableProps
  return {
    ...preview,
    columns: preview.columns.map((column) => {
      return { ...column, nullText: '' }
    }),
    heightFill: undefined,
    heightMode: 'auto',
    nullText: '',
    resolvedMerges: undefined,
    rowOffset: 0,
    rows: [preview.columns.map(() => '')],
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
