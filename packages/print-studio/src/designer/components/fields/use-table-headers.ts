import type { Ref } from 'vue'

import { computed, ref } from 'vue'

import type {
  TableColumn,
  TableProps,
} from '../../../elements/table/table-style'

import { tableHeaderRows } from '../../../elements/table/table-structure'

export function useTableHeaders(options: {
  columnBinding: (column: TableColumn) => string | undefined
  commit: () => void
  table: Ref<TableProps>
  write: (patch: Record<string, unknown>) => void
}) {
  const { table } = options
  const edited = ref(false)
  const rows = computed(() => tableHeaderRows(table.value))
  const isCustom = computed(() => Boolean(table.value.headerRows?.length))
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
      const bind = column.rowNumber
        ? column.bind
        : column.bind || options.columnBinding(column)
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

  return {
    commitText,
    setText,
  }
}
