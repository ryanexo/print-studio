<script setup lang="ts">
import { computed, ref, useId } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TableProps } from '../../../elements/table/table-style'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { splitPath } from '../../../core/data-context'
import { flattenSourceFields } from '../../../core/data-source'
import {
  restoreStaticBody,
  suspendStaticBody,
} from '../../../elements/table/table-structure'
import { asTableProps } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import BindingPicker from '../binding/binding-picker.vue'
import DesignerField from '../forms/designer-field.vue'
import TableColumnPicker from './field-table/table-column-picker.vue'
import { useTableColumnBindings } from './use-table-column-bindings'

const bem = useClassPrefix()
const props = defineProps<{
  node: ElementNode
  propsObject: Record<string, unknown>
  stacked?: boolean
}>()
const emit = defineEmits<{ commit: [] }>()
const store = useEditorContext().store()
const pickerOpen = ref(false)
const sourceInputName = useId()
const restoredPath = ref<string>()
const rowsBinding = computed(() => props.node.bindings?.rows ?? '')
const pendingPath = ref('')
const { rowsSchema } = useTableColumnBindings(() => pendingPath.value)
const { columnBinding } = useTableColumnBindings(() => rowsBinding.value)
const table = computed(() => asTableProps(props.propsObject))
const pendingTable = computed(() =>
  rowsBinding.value
    ? table.value
    : suspendStaticBody(table.value, props.node.width),
)
const replaceWarning = computed(() => {
  const { cellOverrides, merges, rows } =
    props.propsObject as Partial<TableProps>
  if (
    !rowsBinding.value &&
    (rows?.length || merges?.length || Object.keys(cellOverrides ?? {}).length)
  ) {
    return trans('designer.fieldTable.replaceStaticDataWarning')
  }
  return undefined
})
const sourceLabel = computed(() => {
  const [key] = splitPath(rowsBinding.value)
  const label = store.dataSource.list.find((entry) => entry.key === key)?.label
  return label === rowsBinding.value ? undefined : label
})

function changeSource(value: number | string): void {
  if (value === 'dynamic') {
    pickerOpen.value = true
    return
  }
  const bindings = { ...props.node.bindings }
  delete bindings.rows
  const width = table.value.staticBody?.widthMm
  store.element.update(
    props.node.id,
    {
      bindings,
      props: { ...restoreStaticBody(table.value) },
      ...(width && { width }),
    },
    { transient: true },
  )
  emit('commit')
}

function applyBinding(path: string): void {
  if (!path.trim()) {
    return
  }
  pickerOpen.value = false
  pendingPath.value = path
  if (!flattenSourceFields(rowsSchema.value, '', 'scalar').length) {
    confirmSource(pendingTable.value)
  }
}

/** 两步选择共享一次提交；字段弹窗取消时文档保持原样。 */
function confirmSource(result: TableProps): void {
  const path = pendingPath.value
  pendingPath.value = ''
  if (path === rowsBinding.value && result === table.value) {
    return
  }
  store.element.update(
    props.node.id,
    { bindings: { ...props.node.bindings, rows: path }, props: { ...result } },
    { transient: true },
  )
  emit('commit')
}

useRestoredUiState('binding', (state) => {
  const matches = state?.nodeId === props.node.id && state.field === 'rows'
  restoredPath.value = matches ? state.path : undefined
  pickerOpen.value = matches
})
</script>

<template>
  <div
    data-test-part="table-data-source"
    class="min-w-0"
    :class="[bem('table-data-source'), { 'pt-2 pb-3': !stacked }]"
  >
    <designer-field
      :label="trans('designer.fieldTable.dataSourceLabel')"
      :stacked="stacked"
    >
      <div
        data-test-part="table-data-source__content"
        class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
        :class="bem('table-data-source__content')"
      >
        <t-radio-group
          data-part="table-data-source__mode"
          class="shrink-0"
          size="medium"
          :name="sourceInputName"
          :value="
            pickerOpen || pendingPath || rowsBinding ? 'dynamic' : 'static'
          "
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
        <div
          v-if="rowsBinding"
          data-test-part="table-data-source__binding"
          class="flex min-w-0 flex-1 basis-40 items-center gap-2"
          :class="bem('table-data-source__binding')"
        >
          <div
            class="min-w-0 truncate [font:var(--td-font-body-medium)]"
            :title="
              sourceLabel ? `${sourceLabel} · ${rowsBinding}` : rowsBinding
            "
            :class="bem('table-data-source__details')"
          >
            <span v-if="sourceLabel">{{ sourceLabel }} ·</span>
            <code class="text-ink-dim">{{ rowsBinding }}</code>
          </div>
          <t-button
            class="shrink-0"
            variant="outline"
            @click="pickerOpen = true"
          >
            {{ trans('designer.fieldTable.changeSourceButton') }}
          </t-button>
        </div>
      </div>
    </designer-field>
    <table-column-picker
      v-if="pendingPath"
      changing-source
      :relative-to="pendingPath"
      :table="pendingTable"
      :width-mm="node.width"
      :schema="rowsSchema"
      :column-bindings="
        table.columns.map((column) => columnBinding(column) ?? column.bind)
      "
      @apply="confirmSource"
      @close="pendingPath = ''"
    />
    <binding-picker
      v-if="pickerOpen"
      :sources="store.dataSource.list"
      mode="collection"
      :initial-path="restoredPath ?? rowsBinding"
      :replace-warning="replaceWarning"
      :title="trans('designer.fieldTable.pickSourceTitle')"
      @apply="applyBinding"
      @close="pickerOpen = false"
    />
  </div>
</template>
