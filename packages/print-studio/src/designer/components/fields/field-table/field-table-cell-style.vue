<script setup lang="ts">
import { ref } from 'vue'

import type { TableCellOverride } from '../../../../elements/table/table-style'

import { trans } from '../../../../locales/runtime'
import FieldTableStyleEditor from './field-table-style-editor.vue'

defineProps<{
  address: string
  appearance: TableCellOverride
  hasOverrides: boolean
}>()
const emit = defineEmits<{
  'update:override': [patch?: TableCellOverride]
}>()
const editing = ref(false)

function setInherited(value: boolean): void {
  editing.value = !value
  if (value) {
    emit('update:override')
  }
}

function update(patch: TableCellOverride): void {
  editing.value = false
  emit('update:override', patch)
}
</script>

<template>
  <field-table-style-editor
    :inherit-label="trans('designer.fieldTable.inheritCellStyleLabel')"
    :inherited="!hasOverrides && !editing"
    :label="trans('designer.fieldTable.cellStyleLabel', { address })"
    :appearance="appearance"
    @patch="update"
    @update:inherited="setInherited"
  />
</template>
