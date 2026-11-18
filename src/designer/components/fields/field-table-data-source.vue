<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import type { ElementNode } from '@/core/types'

import { useRestoredUiState } from '@/designer/composables/use-restored-ui-state'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'

const props = defineProps<{
  node: ElementNode
  propsObject: Record<string, unknown>
}>()
const emit = defineEmits<{ commit: [] }>()
const store = useEditorContext().store()
const pickerOpen = ref(false)
const sourceInputName = useId()
const restoredPath = ref<string>()
const rowsBinding = computed(() => props.node.bindings?.rows ?? '')
const source = computed(() => {
  return store.dataSource.list.find((entry) => {
    return (
      rowsBinding.value === entry.key ||
      rowsBinding.value.startsWith(`${entry.key}.`)
    )
  })
})

function changeSource(value: number | string): void {
  if (value === 'dynamic') {
    pickerOpen.value = true
    return
  }
  const bindings = { ...props.node.bindings }
  delete bindings.rows
  store.element.update(
    props.node.id,
    { bindings, props: { ...props.propsObject, sourceRows: undefined } },
    { transient: true },
  )
  emit('commit')
}

function applyBinding(path: string): void {
  if (!path.trim()) {
    return
  }
  store.element.update(
    props.node.id,
    {
      bindings: { ...props.node.bindings, rows: path },
      props: { ...props.propsObject, cellOverrides: {}, merges: [], rows: [] },
    },
    { transient: true },
  )
  pickerOpen.value = false
  emit('commit')
}

useRestoredUiState('binding', (state) => {
  const matches = state?.nodeId === props.node.id && state.field === 'rows'
  restoredPath.value = matches ? state.path : undefined
  pickerOpen.value = matches
})
</script>

<template>
  <div class="table-data-source">
    <designer-field :label="trans('designer.fieldTable.dataSourceLabel')">
      <div class="table-data-source__content">
        <t-radio-group
          :name="sourceInputName"
          :value="pickerOpen || rowsBinding ? 'dynamic' : 'static'"
          variant="primary-filled"
          @change="changeSource"
        >
          <t-radio-button value="static">
            {{ trans('designer.fieldTable.staticDataLabel') }}
          </t-radio-button>
          <t-radio-button value="dynamic">
            {{ trans('designer.fieldTable.dynamicDataLabel') }}
          </t-radio-button>
        </t-radio-group>
        <div v-if="rowsBinding" class="table-data-source__binding">
          <div class="table-data-source__details">
            <span v-if="source">{{ source.label || source.key }}</span>
            <code>{{ rowsBinding }}</code>
          </div>
          <t-button variant="text" @click="pickerOpen = true">
            {{ trans('designer.fieldTable.changeSourceButton') }}
          </t-button>
        </div>
      </div>
    </designer-field>
    <binding-picker
      v-if="pickerOpen"
      :sources="store.dataSource.list"
      mode="collection"
      :initial-path="restoredPath ?? rowsBinding"
      :title="trans('designer.fieldTable.pickSourceTitle')"
      @apply="applyBinding"
      @close="pickerOpen = false"
    />
  </div>
</template>

<style scoped>
.table-data-source {
  min-width: 0;
  padding: 8px 0 12px;
}
.table-data-source__content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.table-data-source__binding {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  background: var(--color-panel);
}
.table-data-source__details {
  display: flex;
  flex-direction: column;
  gap: 4px;
  line-height: 18px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.table-data-source__binding code {
  color: var(--color-ink-dim);
}
</style>
