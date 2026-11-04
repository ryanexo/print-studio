<template>
  <div class="flex flex-col gap-1">
    <template v-for="(field, index) in fields" :key="index">
      <div
        class="flex items-center gap-1"
        :style="{ paddingLeft: `${depth * 14}px` }"
      >
        <input
          v-model="field.name"
          type="text"
          class="min-w-0 w-[92px] rounded-sm border border-edge bg-panel-3 px-1 py-0.5 font-mono text-[11px] text-ink outline-none focus:border-accent"
          placeholder="字段名"
          spellcheck="false"
          @change="emit('change')"
        />
        <input
          v-model="field.label"
          type="text"
          class="min-w-0 w-[80px] rounded-sm border border-edge bg-panel-3 px-1 py-0.5 text-[11px] text-ink outline-none focus:border-accent"
          placeholder="显示名(可选)"
          @change="emit('change')"
        />
        <select
          v-model="field.type"
          class="w-[64px] shrink-0 rounded-sm border border-edge bg-panel-3 px-0.5 py-0.5 text-[11px] text-ink outline-none focus:border-accent"
          title="字段类型"
          @change="changeFieldType(field)"
        >
          <option value="string">文本</option>
          <option value="number">数值</option>
          <option value="boolean">布尔</option>
          <option value="date">日期</option>
          <option value="object">对象</option>
          <option value="array">数组</option>
        </select>
        <button
          v-if="field.type === 'object' || field.type === 'array'"
          type="button"
          class="h-5 w-5 shrink-0 rounded-sm text-[11px] text-ink-dim hover:bg-panel-3 hover:text-accent"
          :title="field.type === 'array' ? '添加元素字段' : '添加子字段'"
          @click="addChildField(field)"
        >
          +
        </button>
        <button
          type="button"
          class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:bg-panel-3 hover:text-danger"
          title="删除字段"
          @click="removeFieldAt(index)"
        >
          ×
        </button>
      </div>
      <schema-tree-editor
        v-if="field.children?.length"
        :fields="field.children"
        :depth="depth + 1"
        @change="emit('change')"
      />
    </template>
    <button
      type="button"
      class="self-start rounded-sm border border-dashed border-edge px-2 py-0.5 text-[11px] text-ink-dim hover:border-accent hover:text-ink"
      :style="{ marginLeft: `${depth * 14}px` }"
      @click="addNewField()"
    >
      + 添加字段
    </button>
  </div>
</template>

<script setup lang="ts">
import type { DataSourceField, SchemaFieldType } from '@/core/types'

const props = defineProps<{
  depth?: number
  /** 直接就地编辑（响应式数组，模式同 field-table） */
  fields: DataSourceField[]
}>()

const emit = defineEmits<{
  change: []
}>()

const depth = props.depth ?? 0

function addField(): void {
  props.fields.push({ name: `field${props.fields.length + 1}`, type: 'string' })
}

function remove(index: number): void {
  props.fields.splice(index, 1)
}

function addChild(field: DataSourceField): void {
  if (!field.children) {
    field.children = []
  }
  field.children.push({
    name: `field${field.children.length + 1}`,
    type: 'string',
  })
}

/** 切为 object / array 时补 children；切走时清掉，避免残留非法结构 */
function onTypeChange(field: DataSourceField): void {
  const nested = field.type === 'object' || field.type === 'array'
  if (nested && !field.children) {
    field.children = [{ name: 'name', type: 'string' as SchemaFieldType }]
  }
  if (!nested && field.children) {
    delete field.children
  }
}

/** 多语句交互统一收敛为单语句处理器（内联多语句与 prettier 格式化不兼容） */
function changeFieldType(field: DataSourceField): void {
  onTypeChange(field)
  emit('change')
}

function addChildField(field: DataSourceField): void {
  addChild(field)
  emit('change')
}

function removeFieldAt(index: number): void {
  remove(index)
  emit('change')
}

function addNewField(): void {
  addField()
  emit('change')
}
</script>
