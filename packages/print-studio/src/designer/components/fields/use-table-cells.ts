import type { Ref } from 'vue'

import { computed } from 'vue'

import type { TableCellMerge } from '../../../elements/table/table-style'

import { computeMergeMap, mergeKey } from '../../../elements/table/table-layout'
import { trans } from '../../../locales/runtime'
import { useTableSelection } from './use-table-selection'

export function useTableCells(options: {
  columnCount: Ref<number>
  commit: () => void
  merges: Ref<TableCellMerge[]>
  rows: Ref<string[][]>
}) {
  const { columnCount, commit, merges, rows } = options
  const selectionState = useTableSelection({
    cellSelector: '[data-row]',
    columnCount,
    getCell(element) {
      return {
        col: Number(element.dataset.col),
        row: Number(element.dataset.row),
      }
    },
    merges,
    rootSelector: '[data-table-rows-grid]',
    rows,
    tag: 'table-row-selection',
  })
  const { selection } = selectionState
  const selectedCell = computed(() => {
    const range = selection.value
    return range ? { col: range.col, row: range.row } : null
  })
  const canMergeSelection = computed(() => {
    const range = selection.value
    return Boolean(
      range &&
      (range.colspan > 1 || range.rowspan > 1) &&
      !merges.value.some(
        (merge) =>
          merge.row === range.row &&
          merge.col === range.col &&
          merge.rowspan === range.rowspan &&
          merge.colspan === range.colspan,
      ),
    )
  })
  const mergeMap = computed(() => {
    return computeMergeMap(
      Array.from({ length: columnCount.value }, () => {
        return { align: 'left' as const, title: '', width: 1 }
      }),
      rows.value,
      merges.value,
    )
  })
  const coveredCells = computed(() => mergeMap.value.covered)
  const canCancelMerge = computed(() => merges.value.some(isMergeSelected))

  function isMergeSelected(merge: TableCellMerge): boolean {
    const range = selection.value
    return Boolean(
      range &&
      merge.row >= range.row &&
      merge.col >= range.col &&
      merge.row < range.row + range.rowspan &&
      merge.col < range.col + range.colspan,
    )
  }

  function mergeSelection(): void {
    if (!selection.value || !canMergeSelection.value) {
      return
    }
    merges.value = [
      ...merges.value.filter((merge) => !isMergeSelected(merge)),
      { ...selection.value },
    ]
    commit()
  }

  function cancelMerge(): void {
    if (!canCancelMerge.value) {
      return
    }
    merges.value = merges.value.filter((merge) => !isMergeSelected(merge))
    commit()
  }

  function sheetCellStyle(row: number, col: number): Record<string, string> {
    const span = mergeMap.value.spans.get(mergeKey(row, col))
    return {
      gridColumn: `${col + 2} / span ${span?.colspan ?? 1}`,
      gridRow: `${row + 2} / span ${span?.rowspan ?? 1}`,
    }
  }

  function mergedCellTitle(row: number, col: number): string | undefined {
    const span = mergeMap.value.spans.get(mergeKey(row, col))
    if (!span) {
      return undefined
    }
    return trans('designer.fieldTable.mergedCellTitle', { ...span })
  }

  function addNewRow(): void {
    rows.value.push(
      Array.from({ length: Math.max(1, columnCount.value) }, () => ''),
    )
    commit()
  }

  function removeRowEntry(index: number): void {
    rows.value.splice(index, 1)
    merges.value = merges.value
      .filter((merge) => merge.row !== index)
      .map((merge) => {
        if (merge.row > index) {
          return { ...merge, row: merge.row - 1 }
        }
        if (merge.row + merge.rowspan > index) {
          return { ...merge, rowspan: merge.rowspan - 1 }
        }
        return merge
      })
      .filter((merge) => merge.colspan > 1 || merge.rowspan > 1)
    selectionState.clear()
    commit()
  }

  return {
    ...selectionState,
    addNewRow,
    canCancelMerge,
    cancelMerge,
    canMergeSelection,
    coveredCells,
    mergedCellTitle,
    mergeSelection,
    removeRowEntry,
    selectedCell,
    sheetCellStyle,
  }
}
