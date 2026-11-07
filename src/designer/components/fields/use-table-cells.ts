import type { Ref } from 'vue'

import { computed, ref, watch } from 'vue'

import type { TableCellMerge } from '@/elements/shared/table-style'

import { computeMergeMap, mergeKey } from '@/elements/shared/table-layout'
import { trans } from '@/locales/runtime'

interface CellAnchor extends TableCellMerge {
  index: number
}

export function useTableCells(options: {
  columnCount: Ref<number>
  commit: () => void
  merges: Ref<TableCellMerge[]>
  rows: Ref<string[][]>
}) {
  const { columnCount, commit, merges, rows } = options
  const selectedCell = ref<null | { col: number; row: number }>(null)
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
  const anchor = computed<CellAnchor | null>(() => {
    const cell = selectedCell.value
    if (!cell) {
      return null
    }
    const index = merges.value.findIndex((merge) => {
      return (
        cell.col >= merge.col &&
        cell.col < merge.col + merge.colspan &&
        cell.row >= merge.row &&
        cell.row < merge.row + merge.rowspan
      )
    })
    return index < 0
      ? { ...cell, colspan: 1, index, rowspan: 1 }
      : { ...merges.value[index], index }
  })
  const canMergeRight = computed(() => canExtend(1, 0))
  const canMergeDown = computed(() => canExtend(0, 1))
  const canCancelMerge = computed(() => (anchor.value?.index ?? -1) >= 0)

  function canExtend(columns: number, rowCount: number): boolean {
    const current = anchor.value
    if (!current || !rows.value.length || !columnCount.value) {
      return false
    }
    const colEnd = current.col + current.colspan + columns
    const rowEnd = current.row + current.rowspan + rowCount
    return (
      colEnd <= columnCount.value &&
      rowEnd <= rows.value.length &&
      !merges.value.some((merge, index) => {
        return (
          index !== current.index &&
          current.col < merge.col + merge.colspan &&
          colEnd > merge.col &&
          current.row < merge.row + merge.rowspan &&
          rowEnd > merge.row
        )
      })
    )
  }

  function selectCell(row: number, col: number): void {
    selectedCell.value = { col, row }
  }

  function extendMerge(columns: number, rowCount: number): void {
    const current = anchor.value
    if (!current || !canExtend(columns, rowCount)) {
      return
    }
    const entry = {
      col: current.col,
      colspan: current.colspan + columns,
      row: current.row,
      rowspan: current.rowspan + rowCount,
    }
    if (current.index >= 0) {
      merges.value.splice(current.index, 1, entry)
    } else {
      merges.value.push(entry)
    }
    commit()
  }

  function mergeRight(): void {
    extendMerge(1, 0)
  }

  function mergeDown(): void {
    extendMerge(0, 1)
  }

  function cancelMerge(): void {
    if (!anchor.value || anchor.value.index < 0) {
      return
    }
    merges.value.splice(anchor.value.index, 1)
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
    selectedCell.value = null
    commit()
  }

  watch([rows, columnCount], () => {
    const cell = selectedCell.value
    if (
      cell &&
      (cell.row >= rows.value.length || cell.col >= columnCount.value)
    ) {
      selectedCell.value = null
    }
  })

  return {
    addNewRow,
    canCancelMerge,
    cancelMerge,
    canMergeDown,
    canMergeRight,
    coveredCells,
    mergedCellTitle,
    mergeDown,
    mergeRight,
    removeRowEntry,
    selectCell,
    selectedCell,
    sheetCellStyle,
  }
}
