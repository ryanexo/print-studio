<script setup lang="ts">
import { computed, reactive } from 'vue'

import type { DataSourceField, SchemaFieldType } from '@/core/types'

import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'

const props = defineProps<{
  /** 数组子字段路径是否插入 [0]（绝对取值）；false = 相对路径（循环上下文内取值） */
  arrayIndexing?: boolean
  fields: DataSourceField[]
  /** 路径前缀（父级路径），根级传空串 */
  pathPrefix?: string
  /** 当前选中的路径（高亮） */
  selected?: string
  /** 透明根数组：schema 根部仅有一个数组字段时，其绑定路径 = 数据源键本身 */
  transparentRootArray?: boolean
}>()

const emit = defineEmits<{
  select: [path: string, field: DataSourceField]
}>()

const typeLabelKeys: Record<SchemaFieldType, string> = {
  array: 'designer.fieldTree.array',
  boolean: 'designer.fieldTree.boolean',
  date: 'designer.fieldTree.date',
  number: 'designer.fieldTree.number',
  object: 'designer.fieldTree.object',
  string: 'designer.fieldTree.string',
}

const expanded = reactive(new Set<string>())

interface TreeNode {
  field: DataSourceField
  path: string
}

const nodes = computed<TreeNode[]>(function () {
  const prefix = props.pathPrefix ?? ''
  return props.fields.map(function (field) {
    let path = prefix
    if (!isTransparentRoot(field)) {
      path = prefix ? `${prefix}.${field.name}` : field.name
    }
    return { field, path }
  })
})

/** 根部透明数组：路径即数据源键（input.items 直接就是数组） */
function isTransparentRoot(field: DataSourceField): boolean {
  return props.transparentRootArray === true && field.type === 'array'
}

function toggle(path: string): void {
  if (expanded.has(path)) {
    expanded.delete(path)
  } else {
    expanded.add(path)
  }
}

/** 数组子字段的前缀：绝对模式插入 [0]，相对模式保持同级（用于列绑定 / 循环内取值） */
function childPrefix(node: TreeNode): string {
  if (node.field.type !== 'array') {
    return node.path
  }
  return props.arrayIndexing === false ? '' : `${node.path}[0]`
}

/** 有子字段先展开/收起；点击始终上报，由父级（选择器）裁决是否可选并给出反馈 */
function onClick(node: TreeNode): void {
  if (node.field.children?.length) {
    toggle(node.path)
  }
  emit('select', node.path, node.field)
}
</script>

<template>
  <ul class="m-0 flex list-none flex-col gap-px p-0">
    <li v-for="node in nodes" :key="node.path">
      <div
        class="flex cursor-pointer items-center gap-1 rounded-sm px-1 py-1 text-[11px] hover:bg-panel-3"
        :class="{ 'bg-accent/15 text-accent': selected === node.path }"
        :title="node.path"
        @click="onClick(node)"
      >
        <t-button
          v-if="node.field.children?.length"
          variant="text"
          shape="square"
          size="small"
          type="button"
          class="flex h-4 w-4 shrink-0 items-center justify-center text-ink-dim hover:text-ink"
          @click.stop="toggle(node.path)"
        >
          <icon
            :name="expanded.has(node.path) ? 'chevron-down' : 'chevron-right'"
            class="h-3 w-3"
          />
        </t-button>
        <span v-else class="h-4 w-4 shrink-0"></span>
        <span class="min-w-0 flex-1 truncate text-ink">
          {{ node.field.label || node.field.name }}
          <span v-if="node.field.label" class="ml-1 text-ink-dim/70">
            {{ node.field.name }}
          </span>
        </span>
        <span
          v-if="node.field.type === 'array'"
          class="shrink-0 rounded-sm bg-accent/15 px-1 text-[9px] text-accent"
        >
          {{ trans('designer.fieldTree.array') }}
        </span>
        <span v-else class="shrink-0 text-[9px] text-ink-dim/60">
          {{ trans(typeLabelKeys[node.field.type]) }}
        </span>
      </div>
      <field-tree
        v-if="node.field.children?.length && expanded.has(node.path)"
        :fields="node.field.children"
        :path-prefix="childPrefix(node)"
        :array-indexing="arrayIndexing"
        :transparent-root-array="false"
        :selected="selected"
        class="pl-4"
        @select="(path, field) => emit('select', path, field)"
      />
    </li>
  </ul>
</template>
