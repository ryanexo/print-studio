<script setup lang="ts">
import FieldTable from '../fields/field-table.vue'

withDefaults(
  defineProps<{
    /** 节点数据绑定（表格控件据此派生行绑定状态与相对绑定根路径） */
    bindings?: Record<string, string>
    tableMode?: 'columns' | 'rows' | 'summary'
  }>(),
  { bindings: undefined, tableMode: 'rows' },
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
    :bindings="bindings"
    :table-mode="tableMode"
    @commit="commit"
  />
</template>
