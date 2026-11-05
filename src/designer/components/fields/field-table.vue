<script setup lang="ts">
import { computed } from 'vue'

import type { TableColumn } from '@/elements/shared/table-style'

import { usePopupLayer } from '@/components/popup-layer/use-popup-layer'
import Icon from '@/designer/ui/icon.vue'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'

const props = defineProps<{
  /** 只读输入，编辑副本经 update:propsObject 提交 */
  propsObject: Record<string, unknown>
  /** 行数据是否已绑定数据源（显示占位提示） */
  rowsBound?: boolean
  tableMode: 'columns' | 'rows'
}>()

const emit = defineEmits<{
  commit: []
  'update:propsObject': [value: Record<string, unknown>]
}>()

const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const columns = computed(function () {
  return ((props.propsObject.columns as TableColumn[] | undefined) ?? []).map(
    function (column) {
      return { ...column }
    },
  )
})
const rows = computed(function () {
  return ((props.propsObject.rows as string[][] | undefined) ?? []).map(
    function (row) {
      return [...row]
    },
  )
})
const columnCount = computed(function () {
  return columns.value.length
})

const alignOptions = computed(function () {
  return [
    {
      label: trans('designer.fieldTable.leftAlignOption'),
      value: 'left',
    },
    {
      label: trans('designer.fieldTable.centerAlignOption'),
      value: 'center',
    },
    {
      label: trans('designer.fieldTable.rightAlignOption'),
      value: 'right',
    },
  ]
})

function addColumn(): void {
  columns.value.push({
    align: 'left',
    title: trans('designer.fieldTable.defaultColumnTitle', {
      columnNumber: columns.value.length + 1,
    }),
    width: 1,
  })
  for (const row of rows.value) {
    row.push('')
  }
}

function removeColumn(index: number): void {
  columns.value.splice(index, 1)
  for (const row of rows.value) {
    row.splice(index, 1)
  }
}

function addRow(): void {
  const width = Math.max(1, columnCount.value)
  rows.value.push(
    Array.from({ length: width }, function () {
      return ''
    }),
  )
}

function removeRow(index: number): void {
  rows.value.splice(index, 1)
}

function commit(): void {
  emit('update:propsObject', {
    ...props.propsObject,
    columns: columns.value,
    rows: rows.value,
  })
  emit('commit')
}

/** 多语句交互统一收敛为单语句处理器（内联多语句与 prettier 格式化不兼容） */
function addNewColumn(): void {
  addColumn()
  commit()
}

function removeColumnAt(index: number): void {
  removeColumn(index)
  commit()
}

function addNewRow(): void {
  addRow()
  commit()
}

function removeRowAt(index: number): void {
  removeRow(index)
  commit()
}
</script>

<template>
  <div class="field-table">
    <template v-if="tableMode === 'columns'">
      <div
        v-for="(column, index) in columns"
        :key="index"
        class="field-table__entry"
      >
        <designer-field
          :label="trans('designer.fieldTable.columnTitlePlaceholder')"
        >
          <t-input v-model="column.title" @blur="commit" />
          <template #actions>
            <t-button
              variant="text"
              theme="danger"
              shape="square"
              :title="trans('designer.fieldTable.deleteColumnTitle')"
              :aria-label="trans('designer.fieldTable.deleteColumnTitle')"
              @click="removeColumnAt(index)"
            >
              <icon name="trash" class="h-3.5 w-3.5" />
            </t-button>
          </template>
        </designer-field>
        <designer-field
          :label="trans('designer.fieldTable.bindingPlaceholder')"
          :help="trans('designer.fieldTable.bindingTitle')"
        >
          <t-input v-model="column.bind" :spellcheck="false" @blur="commit" />
        </designer-field>
        <designer-field :label="trans('designer.fieldTable.widthWeightTitle')">
          <t-input-number
            v-model="column.width"
            theme="normal"
            :min="0.2"
            :step="0.1"
            @blur="commit"
          />
        </designer-field>
        <designer-field :label="trans('designer.fieldTable.alignTitle')">
          <t-select
            v-model="column.align"
            :popup-props="popupProps"
            :options="alignOptions"
            @popup-visible-change="onVisibleChange"
            @change="commit"
          />
        </designer-field>
      </div>
      <t-button block variant="outline" @click="addNewColumn">
        {{ trans('designer.fieldTable.addColumnButton') }}
      </t-button>
    </template>
    <template v-else>
      <p v-if="rowsBound" class="field-table__hint">
        {{ trans('designer.fieldTable.boundRowsHint') }}
      </p>
      <div
        v-for="(row, rowIndex) in rows"
        :key="rowIndex"
        class="field-table__entry"
      >
        <div class="field-table__heading">
          <span>{{ rowIndex + 1 }}</span>
          <t-button
            variant="text"
            theme="danger"
            shape="square"
            :title="trans('designer.fieldTable.deleteRowTitle')"
            :aria-label="trans('designer.fieldTable.deleteRowTitle')"
            @click="removeRowAt(rowIndex)"
          >
            <icon name="trash" class="h-3.5 w-3.5" />
          </t-button>
        </div>
        <designer-field
          v-for="(column, colIndex) in columns"
          :key="colIndex"
          :label="column.title"
        >
          <t-input v-model="row[colIndex]" @blur="commit" />
        </designer-field>
      </div>
      <t-button block variant="outline" @click="addNewRow">
        {{ trans('designer.fieldTable.addRowButton') }}
      </t-button>
      <p v-if="columnCount === 0" class="field-table__hint">
        {{ trans('designer.fieldTable.noColumnsMessage') }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.field-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.field-table__entry {
  padding: 8px;
  border: 1px solid var(--color-edge);
  border-radius: var(--td-radius-default);
}
.field-table__heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
  color: var(--color-ink-dim);
}
.field-table__hint {
  font-size: 11px;
  line-height: 18px;
  color: var(--color-ink-dim);
}
</style>
