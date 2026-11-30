<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { TableColumn } from '../../../elements/table/table-style'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  createChildContext,
  createDataContext,
  resolvePath,
} from '../../../core/data-context'
import { buildSampleInput } from '../../../core/data-source'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import HintText from '../ui/hint-text.vue'

/** 数据预览行数上限：面板内示意前几行即可 */
const bem = useClassPrefix()
const PREVIEW_ROW_LIMIT = 5

const props = defineProps<{
  /** 节点数据绑定：bindings.rows 为行数据数组路径 */
  bindings?: Record<string, string>
  columns?: unknown
  /** 兼容 s-form 的 value 绑定（本控件只读，不回写） */
  modelValue?: unknown
  node?: ElementNode
}>()

const store = useEditorContext().store()

const rowsBinding = computed(() => {
  return props.bindings?.rows
})

const columns = computed<TableColumn[]>(() => {
  return Array.isArray(props.columns) ? (props.columns as TableColumn[]) : []
})

/** 用数据源示例数据解析绑定数组：设计阶段即可看到打印数据的样子 */
const preview = computed(() => {
  const binding = rowsBinding.value
  if (!binding) {
    return null
  }
  const input = buildSampleInput(store.document.data)
  const context = createDataContext(input)
  const collection = resolvePath(context, binding)
  if (!Array.isArray(collection)) {
    return null
  }
  return collection.slice(0, PREVIEW_ROW_LIMIT)
})

const rowCount = computed(() => {
  const binding = rowsBinding.value
  if (!binding) {
    return 0
  }
  const input = buildSampleInput(store.document.data)
  const collection = resolvePath(createDataContext(input), binding)
  return Array.isArray(collection) ? collection.length : 0
})

function cellValue(item: unknown, index: number, bind?: string): string {
  if (!bind) {
    return ''
  }
  const child = createChildContext(createDataContext({}), {
    collectionPath: rowsBinding.value ?? '',
    index,
    item,
  })
  const value = resolvePath(child, bind)
  return value == null ? '' : String(value)
}
</script>

<template>
  <div
    class="flex min-h-16 min-w-0 w-full flex-col gap-2"
    :class="bem('field-data-preview')"
  >
    <hint-text
      v-if="!rowsBinding"
      :text="trans('designer.fieldDataPreview.unboundTitle')"
    />
    <hint-text
      v-else-if="!preview || preview.length === 0"
      :text="trans('designer.fieldDataPreview.emptyTitle')"
    />
    <template v-else>
      <div
        class="border border-edge overflow-hidden rounded-[var(--td-radius-default)]"
        :class="bem('field-data-preview__table')"
      >
        <div
          data-component="field-data-preview__row"
          class="grid min-h-6 min-w-0 items-center text-ink-dim text-compact bg-(--td-bg-color-secondarycontainer) [grid-template-columns:repeat(auto-fit,_minmax(0,_1fr))]"
          :class="[
            bem('field-data-preview__row'),
            bem('field-data-preview__row--head'),
          ]"
        >
          <span
            v-for="(column, index) in columns"
            :key="index"
            class="text-compact overflow-hidden whitespace-nowrap text-ellipsis [padding:3px_6px]"
            :class="bem('field-data-preview__cell')"
            :title="column.title"
          >
            {{
              column.title ||
              trans('designer.fieldDataPreview.unboundColumnHint')
            }}
          </span>
        </div>
        <div
          v-for="(item, rowIndex) in preview"
          :key="rowIndex"
          data-component="field-data-preview__row"
          class="grid min-h-6 min-w-0 items-center [grid-template-columns:repeat(auto-fit,_minmax(0,_1fr))]"
          :class="bem('field-data-preview__row')"
        >
          <span
            v-for="(column, colIndex) in columns"
            :key="colIndex"
            class="text-compact overflow-hidden whitespace-nowrap text-ellipsis [padding:3px_6px]"
            :class="bem('field-data-preview__cell')"
            :title="cellValue(item, rowIndex, column.bind)"
          >
            {{ cellValue(item, rowIndex, column.bind) }}
          </span>
        </div>
      </div>
      <hint-text
        :text="
          trans('designer.fieldDataPreview.rowsLabel', {
            previewCount: preview.length,
            rowCount,
          })
        "
      />
    </template>
  </div>
</template>

<style scoped>
[data-component='field-data-preview__row']
  + [data-component='field-data-preview__row'] {
  border-top: 1px solid var(--color-edge);
}
</style>
