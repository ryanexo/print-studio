<script setup lang="ts">
import type { ElementNode } from '@/core/types'

import FieldTableStructure from '../fields/field-table-structure.vue'
import FieldTable from '../fields/field-table.vue'

withDefaults(
  defineProps<{
    /** 节点数据绑定（表格控件据此派生行绑定状态与相对绑定根路径） */
    bindings?: Record<string, string>
    node?: ElementNode
    tableMode?: 'columns' | 'headers' | 'rows' | 'structure' | 'summary'
  }>(),
  { bindings: undefined, node: undefined, tableMode: 'rows' },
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
  <field-table-structure
    v-if="tableMode === 'structure'"
    v-model="model"
    :bindings="bindings"
    :node="node"
    @commit="commit"
  />
  <field-table
    v-else
    v-model:props-object="model"
    :bindings="bindings"
    :table-mode="tableMode"
    @commit="commit"
  />
</template>
