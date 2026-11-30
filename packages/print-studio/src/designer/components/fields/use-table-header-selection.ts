import type { Ref } from 'vue'

import type { TableCellMerge } from '../../../elements/table/table-style'

import { useTableSelection } from './use-table-selection'

export function useTableHeaderSelection(options: {
  columnCount: Ref<number>
  merges: Ref<TableCellMerge[]>
  onColumnSelect: (index: number) => void
  rows: Ref<string[][]>
}) {
  return useTableSelection({
    ...options,
    cellSelector: '[data-header-row]',
    getCell(element) {
      return {
        col: Number(element.dataset.headerCol),
        row: Number(element.dataset.headerRow),
      }
    },
    rootSelector: 'table',
    tag: 'table-header-selection',
  })
}
