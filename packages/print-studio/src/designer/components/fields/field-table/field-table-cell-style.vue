<script setup lang="ts">
import { computed, ref } from 'vue'

import type {
  TableCellMerge,
  TableCellOverride,
  TableColumn,
  TableProps,
} from '../../../../elements/table/table-style'

import { resolveTableCellAppearance } from '../../../../elements/table/table-cell-style'
import { trans } from '../../../../locales/runtime'
import FieldTableStyleEditor from './field-table-style-editor.vue'

type CellPosition = Pick<TableCellMerge, 'col' | 'row'>

const props = defineProps<{
  address: string
  cell: CellPosition
  column: TableColumn
  override?: TableCellOverride
  tableProps: TableProps
}>()
const emit = defineEmits<{
  'update:override': [cell: CellPosition, style: TableCellOverride | undefined]
}>()
const editing = ref(false)
const style = computed(() => {
  return resolveTableCellAppearance(props.tableProps, {
    column: props.column,
    kind: 'body',
    override: props.override,
    sourceRowIndex: props.cell.row,
  })
})

function setInherited(value: boolean): void {
  editing.value = !value
  if (value && props.override) {
    emit('update:override', props.cell, undefined)
  }
}

function update(patch: TableCellOverride): void {
  editing.value = false
  emit('update:override', props.cell, { ...props.override, ...patch })
}
</script>

<template>
  <field-table-style-editor
    :inherit-label="trans('designer.fieldTable.inheritCellStyleLabel')"
    :inherited="!override && !editing"
    :label="trans('designer.fieldTable.cellStyleLabel', { address })"
    :appearance="style"
    @patch="update"
    @update:inherited="setInherited"
  />
</template>
