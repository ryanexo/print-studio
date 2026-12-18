import type { TableColumnInput } from '../../../elements/table/table-structure'
import type { TableProps } from '../../../elements/table/table-style'

import {
  insertTableColumn,
  insertTableColumns,
  reindexTableColumns,
} from '../../../elements/table/table-structure'
import { trans } from '../../../locales/runtime'

interface TableColumnEditingOptions {
  getElementWidthMm: () => number | undefined
  getProps: () => TableProps
  onBlocked: () => void
  write: (value: TableProps) => void
}

export function useTableColumns(options: TableColumnEditingOptions) {
  function apply(result: null | TableProps): boolean {
    if (!result) {
      options.onBlocked()
      return false
    }
    options.write(result)
    return true
  }

  /** 单列插入和字段批量插入各提交一次完整的结构变更。 */
  function addColumns(index?: number, fields?: TableColumnInput[]): boolean {
    const props = options.getProps()
    const width = options.getElementWidthMm() ?? 120
    if (fields) {
      return apply(insertTableColumns(props, width, fields, index))
    }
    return apply(
      insertTableColumn(
        props,
        width,
        trans('designer.fieldTable.defaultColumnTitle', {
          columnNumber: props.columns.length + 1,
        }),
        index,
      ),
    )
  }

  function removeColumn(index: number): boolean {
    const order = columnOrder().filter((entry) => entry !== index)
    return apply(reindexTableColumns(options.getProps(), order))
  }

  function moveColumn(from: number, to: number): boolean {
    const order = columnOrder()
    if (
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= order.length ||
      to >= order.length
    ) {
      return false
    }
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    return apply(reindexTableColumns(options.getProps(), order))
  }

  function columnOrder(): number[] {
    return options.getProps().columns.map((_, index) => index)
  }

  return {
    addColumns,
    moveColumn,
    removeColumn,
  }
}
