<template>
  <div class="flex flex-col gap-1">
    <!-- 列定义编辑：标题 / 绑定字段 / 宽度权重 / 对齐 -->
    <template v-if="tableMode === 'columns'">
      <div
        v-for="(column, index) in columns"
        :key="index"
        class="flex items-center gap-1"
      >
        <input
          v-model="column.title"
          type="text"
          class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-ink outline-none focus:border-accent"
          placeholder="列标题"
          @change="$emit('commit')"
        />
        <input
          v-model="column.bind"
          type="text"
          class="w-[64px] shrink-0 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 font-mono text-ink outline-none focus:border-accent"
          :class="column.bind ? 'text-accent/90' : ''"
          placeholder="绑定字段"
          spellcheck="false"
          title="行数据绑定数组后的取值字段（相对路径，留空则按列标题匹配）"
          @change="$emit('commit')"
        />
        <input
          v-model.number="column.width"
          type="number"
          :min="0.2"
          :step="0.1"
          class="w-12 shrink-0 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-ink outline-none focus:border-accent"
          title="宽度权重"
          @change="$emit('commit')"
        />
        <select
          v-model="column.align"
          class="w-14 shrink-0 rounded-sm border border-edge bg-panel-3 px-0.5 py-0.5 text-ink outline-none focus:border-accent"
          title="对齐"
          @change="$emit('commit')"
        >
          <option value="left">左</option>
          <option value="center">中</option>
          <option value="right">右</option>
        </select>
        <button
          type="button"
          class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:bg-panel-3 hover:text-danger"
          title="删除列"
          @click="removeColumnAt(index)"
        >
          ×
        </button>
      </div>
      <button
        type="button"
        class="self-start rounded-sm border border-dashed border-edge px-2 py-0.5 text-ink-dim hover:border-accent hover:text-ink"
        @click="addNewColumn()"
      >
        + 添加列
      </button>
    </template>

    <!-- 行数据编辑：按列定义逐格输入 -->
    <template v-else>
      <p
        v-if="rowsBound"
        class="rounded-sm bg-accent/10 px-1.5 py-1 text-[10px] leading-4 text-accent/90"
      >
        行数据已绑定数据源，打印时按绑定生成；下方内容仅作设计时占位
      </p>
      <div
        v-for="(row, rowIndex) in rows"
        :key="rowIndex"
        class="flex items-center gap-1"
      >
        <span class="w-4 shrink-0 text-right text-[10px] text-ink-dim">
          {{ rowIndex + 1 }}
        </span>
        <input
          v-for="colIndex in columnCount"
          :key="colIndex"
          v-model="row[colIndex - 1]"
          type="text"
          class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-ink outline-none focus:border-accent"
          @change="$emit('commit')"
        />
        <button
          type="button"
          class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:bg-panel-3 hover:text-danger"
          title="删除行"
          @click="removeRowAt(rowIndex)"
        >
          ×
        </button>
      </div>
      <button
        type="button"
        class="self-start rounded-sm border border-dashed border-edge px-2 py-0.5 text-ink-dim hover:border-accent hover:text-ink"
        @click="addNewRow()"
      >
        + 添加行
      </button>
      <p v-if="columnCount === 0" class="text-[10px] text-ink-dim">
        请先在"列定义"中添加列
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'
import type { TableColumn } from '@/elements/shared/table-style'

const props = defineProps<{
  /**
   * 所属元素节点：直接读改 node.props 的 columns / rows（响应式读取下沉到本控件，
   * schema 层只传 node 引用，避免表单因任意 props 写入而全量重挂）
   */
  node: ElementNode
  tableMode: 'columns' | 'rows'
}>()

const emit = defineEmits<{
  commit: []
}>()

/** s-form 值绑定契约的占位：本控件经 node.props 直改 columns / rows，不产生值更新 */
defineModel<unknown>()

const columns = computed(
  () => (props.node.props.columns as TableColumn[] | undefined) ?? [],
)
const rows = computed(
  () => (props.node.props.rows as string[][] | undefined) ?? [],
)
const columnCount = computed(() => columns.value.length)

/** 行数据是否已绑定数据源（显示占位提示） */
const rowsBound = computed(() => Boolean(props.node.bindings?.rows))

function addColumn(): void {
  columns.value.push({
    align: 'left',
    title: `列 ${columns.value.length + 1}`,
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
  rows.value.push(Array.from({ length: width }, () => ''))
}

function removeRow(index: number): void {
  rows.value.splice(index, 1)
}

/** 多语句交互统一收敛为单语句处理器（内联多语句与 prettier 格式化不兼容） */
function addNewColumn(): void {
  addColumn()
  emit('commit')
}

function removeColumnAt(index: number): void {
  removeColumn(index)
  emit('commit')
}

function addNewRow(): void {
  addRow()
  emit('commit')
}

function removeRowAt(index: number): void {
  removeRow(index)
  emit('commit')
}
</script>
