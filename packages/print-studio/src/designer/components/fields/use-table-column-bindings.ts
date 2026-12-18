import { computed } from 'vue'

import type { TableColumn } from '../../../elements/table/table-style'

import {
  createChildContext,
  createDataContext,
  guessColumnBind,
  resolvePath,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import { findBindingField } from '../../../core/data-source-path'
import { useEditorContext } from '../../context/editor-context'

/** 列设置、表头编辑和字段选择共用行上下文；缺少示例值时按字段树推断列绑定。 */
export function useTableColumnBindings(
  getRowsBinding: () => string | undefined,
) {
  const store = useEditorContext().store()
  const rowsBinding = computed(getRowsBinding)
  const rowsSchema = computed(() => {
    const path = rowsBinding.value
    const field = path
      ? findBindingField(store.dataSource.list, path)?.field
      : undefined
    return field?.type === 'array' ? (field.children ?? []) : []
  })
  const schemaRow = computed(() =>
    Object.fromEntries(rowsSchema.value.map(({ name }) => [name, null])),
  )
  const sampleRowsContext = computed(() => {
    const path = rowsBinding.value
    if (!path) {
      return undefined
    }
    const context = createDataContext(buildSampleInput(store.document.data))
    const rows = resolvePath(context, path)
    if (!Array.isArray(rows) || rows.length === 0) {
      return undefined
    }
    return createChildContext(context, {
      collectionPath: path,
      index: 0,
      item: rows[0],
    })
  })

  function columnBinding(column: TableColumn): string | undefined {
    if (column.rowNumber) {
      return '$rowNumber'
    }
    if (!rowsBinding.value) {
      return undefined
    }
    return (
      column.bind?.trim() ||
      guessColumnBind(
        column.title,
        sampleRowsContext.value?.loops.at(-1)?.item,
      ) ||
      guessColumnBind(column.title, schemaRow.value) ||
      undefined
    )
  }

  return { columnBinding, rowsBinding, rowsSchema, sampleRowsContext }
}
