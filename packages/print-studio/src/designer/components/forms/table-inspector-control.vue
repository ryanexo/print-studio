<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { resolvePageExtensionNode } from '../../../core/page-extensions'
import { useEditorContext } from '../../context/editor-context'
import FieldTableDataSource from '../fields/field-table-data-source.vue'
import FieldTableStructure from '../fields/field-table-structure.vue'
import FieldTable from '../fields/field-table.vue'
import FieldTableMergeRules from '../fields/field-table/field-table-merge-rules.vue'

const bem = useClassPrefix()
const props = withDefaults(
  defineProps<{
    /** 节点数据绑定（表格控件据此派生行绑定状态与相对绑定根路径） */
    bindings?: Record<string, string>
    node?: ElementNode
    tableMode?:
      | 'columns'
      | 'headers'
      | 'layout'
      | 'mergeRules'
      | 'rows'
      | 'structure'
      | 'summary'
  }>(),
  { bindings: undefined, node: undefined, tableMode: 'rows' },
)

const model = defineModel<Record<string, unknown>>({
  default: function () {
    return {}
  },
})
const emit = defineEmits<{ commit: [] }>()
const ctx = useEditorContext()
const structureNode = computed(() => {
  if (props.tableMode !== 'layout' || !props.node) {
    return props.node
  }
  return resolvePageExtensionNode(
    ctx.store().document.data,
    { ...props.node, props: model.value },
    ctx.elements,
  )
})
const structureModel = computed({
  get() {
    if (props.tableMode !== 'layout' || !props.node) {
      return model.value
    }
    return structureNode.value?.props ?? model.value
  },
  set(value) {
    model.value = value
  },
})

function commit(): void {
  emit('commit')
}
</script>

<template>
  <div class="min-w-0 w-full" :class="bem('table-inspector-control')">
    <field-table-data-source
      v-if="node && (tableMode === 'rows' || tableMode === 'structure')"
      :node="node"
      :props-object="model"
      @commit="commit"
    />
    <field-table-structure
      v-if="tableMode === 'structure' || tableMode === 'layout'"
      v-model="structureModel"
      :width-only="tableMode === 'layout'"
      :bindings="tableMode === 'layout' ? structureNode?.bindings : bindings"
      :node="structureNode"
      @commit="commit"
    />
    <field-table-merge-rules
      v-else-if="tableMode === 'mergeRules'"
      v-model:props-object="model"
      :bindings="bindings"
      embedded
      @commit="commit"
    />
    <field-table
      v-else-if="tableMode !== 'rows' || !bindings?.rows"
      v-model:props-object="model"
      :bindings="bindings"
      :table-mode="tableMode"
      @commit="commit"
    />
  </div>
</template>
