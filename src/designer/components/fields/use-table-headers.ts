import type { Ref } from 'vue'

import { computed, ref } from 'vue'

import type { TableCellMerge, TableProps } from '@/elements/shared/table-style'

import {
  createDataContext,
  guessColumnBind,
  resolvePath,
} from '@/core/data-context'
import {
  changeTableHeaderMode,
  tableHeaderRows,
} from '@/elements/shared/table-structure'

export function useTableHeaders(options: {
  clearSelection: () => void
  commit: () => void
  getInput: () => Record<string, unknown>
  getRowsBinding: () => string | undefined
  onBlocked: () => void
  selection: Ref<null | TableCellMerge>
  table: Ref<TableProps>
  write: (patch: Record<string, unknown>) => void
}) {
  const { selection, table } = options
  const confirmSingle = ref(false)
  const edited = ref(false)
  const rows = computed(() => tableHeaderRows(table.value))
  const isCustom = computed(() => Boolean(table.value.headerRows?.length))
  const canMerge = computed(() => {
    const current = selection.value
    return Boolean(
      current &&
      (current.colspan > 1 || current.rowspan > 1) &&
      !(table.value.headerMerges ?? []).some((merge) => {
        return (
          current.row === merge.row &&
          current.col === merge.col &&
          current.rowspan === merge.rowspan &&
          current.colspan === merge.colspan
        )
      }),
    )
  })
  const canSplit = computed(() =>
    (table.value.headerMerges ?? []).some(isMergeSelected),
  )

  function isMergeSelected(merge: TableCellMerge): boolean {
    const current = selection.value
    return Boolean(
      current &&
      merge.row >= current.row &&
      merge.row < current.row + current.rowspan &&
      merge.col >= current.col &&
      merge.col < current.col + current.colspan,
    )
  }

  function changeMode(value: unknown): void {
    const custom = value === 'custom'
    if (custom === isCustom.value) {
      return
    }
    if (!custom) {
      confirmSingle.value = true
      return
    }
    options.write(changeTableHeaderMode(table.value, true))
    options.commit()
    options.clearSelection()
  }

  function confirmSingleHeader(): void {
    options.write(changeTableHeaderMode(table.value, false))
    options.commit()
    confirmSingle.value = false
    options.clearSelection()
  }

  function setText(row: number, col: number, value: unknown): void {
    const text = String(value)
    if ((rows.value[row]?.[col] ?? '') === text) {
      return
    }
    edited.value = true
    if (isCustom.value) {
      const headerRows = rows.value.map((entry) => [...entry])
      headerRows[row][col] = text
      options.write({ headerRows })
      return
    }
    const columns = table.value.columns.map((column, index) => {
      if (index !== col) {
        return column
      }
      let bind = column.bind
      const binding = options.getRowsBinding()
      if (!bind && binding) {
        const collection = resolvePath(
          createDataContext(options.getInput()),
          binding,
        )
        if (Array.isArray(collection) && collection.length > 0) {
          bind = guessColumnBind(column.title, collection[0]) || undefined
        }
      }
      return { ...column, bind, title: text }
    })
    options.write({ columns })
  }

  function commitText(): void {
    if (edited.value) {
      edited.value = false
      options.commit()
    }
  }

  function mergeSelection(): void {
    if (!isCustom.value || !selection.value || !canMerge.value) {
      return
    }
    options.write({
      headerMerges: [
        ...(table.value.headerMerges ?? []).filter(
          (merge) => !isMergeSelected(merge),
        ),
        { ...selection.value },
      ],
    })
    options.commit()
  }

  function splitSelection(): void {
    options.write({
      headerMerges: (table.value.headerMerges ?? []).filter(
        (merge) => !isMergeSelected(merge),
      ),
    })
    options.commit()
  }

  function addRow(): void {
    options.write({
      headerRows: [...rows.value, table.value.columns.map(() => '')],
    })
    options.commit()
  }

  function removeRow(): void {
    const rowIndex = selection.value?.row
    if (rowIndex === undefined || rows.value.length <= 1) {
      return
    }
    const merges = table.value.headerMerges ?? []
    if (
      merges.some(
        (merge) =>
          rowIndex >= merge.row && rowIndex < merge.row + merge.rowspan,
      )
    ) {
      options.onBlocked()
      return
    }
    options.write({
      headerMerges: merges.map((merge) => {
        return merge.row > rowIndex ? { ...merge, row: merge.row - 1 } : merge
      }),
      headerRows: rows.value.filter((_, index) => index !== rowIndex),
    })
    options.commit()
    options.clearSelection()
  }

  return {
    addRow,
    canMerge,
    canSplit,
    changeMode,
    commitText,
    confirmSingle,
    confirmSingleHeader,
    isCustom,
    mergeSelection,
    removeRow,
    rows,
    setText,
    splitSelection,
  }
}
