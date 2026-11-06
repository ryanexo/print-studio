<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableColumn } from '@/elements/shared/table-style'

import {
  createChildContext,
  createDataContext,
  resolvePath,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'
import HintText from '@/designer/ui/hint-text.vue'
import { trans } from '@/locales/runtime'

/** 数据预览行数上限：面板内示意前几行即可 */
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

const rowsBinding = computed(function () {
  return props.bindings?.rows
})

const columns = computed<TableColumn[]>(function () {
  return Array.isArray(props.columns) ? (props.columns as TableColumn[]) : []
})

/** 用数据源示例数据解析绑定数组：设计阶段即可看到打印数据的样子 */
const preview = computed(function () {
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

const rowCount = computed(function () {
  const binding = rowsBinding.value
  if (!binding) {
    return 0
  }
  const input = buildSampleInput(store.document.data)
  const collection = resolvePath(createDataContext(input), binding)
  return Array.isArray(collection) ? collection.length : 0
})
</script>

<template>
  <div class="field-data-preview">
    <hint-text
      v-if="!rowsBinding"
      :text="trans('designer.fieldDataPreview.unboundTitle')"
    />
    <hint-text
      v-else-if="!preview || preview.length === 0"
      :text="trans('designer.fieldDataPreview.emptyTitle')"
    />
    <template v-else>
      <div class="field-data-preview__table">
        <div class="field-data-preview__row field-data-preview__row--head">
          <span
            v-for="(column, index) in columns"
            :key="index"
            class="field-data-preview__cell"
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
          class="field-data-preview__row"
        >
          <span
            v-for="(column, colIndex) in columns"
            :key="colIndex"
            class="field-data-preview__cell"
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
.field-data-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  min-width: 0;
  min-height: 64px;
}
.field-data-preview__table {
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
  overflow: hidden;
}
.field-data-preview__row {
  display: grid;
  align-items: center;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  min-width: 0;
  min-height: 24px;
}
.field-data-preview__row + .field-data-preview__row {
  border-top: 1px solid var(--color-edge);
}
.field-data-preview__row--head {
  background: var(--td-bg-color-secondarycontainer);
  color: var(--color-ink-dim);
  font-size: 11px;
}
.field-data-preview__cell {
  padding: 3px 6px;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
