import type { Ref } from 'vue'

import { computed, ref } from 'vue'

import type { TableProps } from '../../../elements/table/table-style'

import {
  createDataContext,
  guessColumnBind,
  resolvePath,
} from '../../../core/data-context'
import { tableHeaderRows } from '../../../elements/table/table-structure'

export function useTableHeaders(options: {
  commit: () => void
  getInput: () => Record<string, unknown>
  getRowsBinding: () => string | undefined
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
      let bind = column.bind
      const binding = options.getRowsBinding()
      if (!column.rowNumber && !bind && binding) {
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

  return {
    commitText,
    setText,
  }
}
