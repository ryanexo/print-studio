<script setup lang="ts">
import FieldTable from '../fields/field-table.vue'

withDefaults(
  defineProps<{
    rowsBound?: boolean
    tableMode?: 'columns' | 'rows'
  }>(),
  { tableMode: 'rows' },
)

const model = defineModel<Record<string, unknown>>({
  default: function () {
    return {}
  },
})
const emit = defineEmits<{ commit: [] }>()

function commit(): void {
  emit('commit')
}
</script>

<template>
  <field-table
    v-model:props-object="model"
    :table-mode="tableMode"
    :rows-bound="rowsBound"
    @commit="commit"
  />
</template>
