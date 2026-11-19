<script setup lang="ts">
import { computed, reactive, watch } from 'vue'

import type { DataSource, DataSourceField, SchemaFieldType } from '@/core/types'

import { sourceAsField } from '@/core/data-source'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

interface TreeNode {
  field: DataSourceField
  path: string
}

const props = defineProps<{
  compact?: boolean
  fields?: DataSourceField[]
  /** 路径前缀（父级路径），根级传空串 */
  pathPrefix?: string
  search?: string
  /** 当前选中的路径（高亮） */
  selected?: string
  source?: DataSource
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

const nodes = computed<TreeNode[]>(() => {
  let fields = props.fields ?? []
  let prefix = props.pathPrefix ?? ''
  if (props.source?.type === 'object') {
    fields = props.source.schema ?? []
    prefix = props.source.key
  } else if (props.source) {
    fields = [sourceAsField(props.source)]
    prefix = ''
  }
  return fields.filter(matchesSearch).map((field) => {
    const path = prefix ? `${prefix}.${field.name}` : field.name
    return { field, path }
  })
})

function matchesSearch(field: DataSourceField): boolean {
  const query = props.search?.trim().toLowerCase()
  if (!query) {
    return true
  }
  return (
    `${field.name} ${field.label ?? ''}`.toLowerCase().includes(query) ||
    Boolean(field.children?.some(matchesSearch))
  )
}

function toggle(path: string): void {
  if (expanded.has(path)) {
    expanded.delete(path)
  } else {
    expanded.add(path)
  }
}

/** 相对路径省略外层集合，但当前项中的嵌套数组仍需索引。 */
function childPrefix(node: TreeNode): string {
  return node.field.type === 'array' ? `${node.path}[0]` : node.path
}

/** 有子字段先展开/收起；点击始终上报，由父级（选择器）裁决是否可选并给出反馈 */
function onClick(node: TreeNode): void {
  if (node.field.children?.length) {
    toggle(node.path)
  }
  emit('select', node.path, node.field)
}

watch(
  () => {
    return props.selected
  },
  (selected) => {
    if (!selected) {
      return
    }
    for (const node of nodes.value) {
      if (
        selected.startsWith(`${node.path}.`) ||
        selected.startsWith(`${node.path}[`)
      ) {
        expanded.add(node.path)
      }
    }
  },
  { immediate: true },
)
</script>

<template>
  <ul class="m-0 flex list-none flex-col gap-px p-0">
    <li v-for="node in nodes" :key="node.path">
      <button
        type="button"
        class="field-tree__row"
        :class="{
          'bg-accent/15 text-accent': selected === node.path,
          'field-tree__row--compact': compact,
        }"
        :title="node.path"
        :aria-pressed="selected === node.path"
        :aria-expanded="
          node.field.children?.length
            ? Boolean(search?.trim()) || expanded.has(node.path)
            : undefined
        "
        @click="onClick(node)"
      >
        <span
          v-if="node.field.children?.length"
          class="flex h-4 w-4 shrink-0 items-center justify-center text-ink-dim hover:text-ink"
        >
          <icon
            :name="
              search?.trim() || expanded.has(node.path)
                ? 'chevron-down'
                : 'chevron-right'
            "
            class="h-3 w-3"
          />
        </span>
        <span v-else class="h-4 w-4 shrink-0"></span>
        <span class="field-tree__label min-w-0 flex-1 truncate text-ink">
          {{ node.field.label || node.field.name }}
          <span class="field-tree__path">
            {{ node.path }}
          </span>
        </span>
        <span
          v-if="node.field.type === 'array'"
          class="shrink-0 rounded-sm bg-accent/15 px-1 text-micro text-accent"
        >
          {{ trans('designer.fieldTree.array') }}
        </span>
        <span v-else class="shrink-0 text-micro text-ink-dim/60">
          {{ trans(typeLabelKeys[node.field.type]) }}
        </span>
      </button>
      <field-tree
        v-if="
          node.field.children?.length &&
          (search?.trim() || expanded.has(node.path))
        "
        :fields="node.field.children"
        :path-prefix="childPrefix(node)"
        :compact="compact"
        :selected="selected"
        :search="matchesSearch({ ...node.field, children: [] }) ? '' : search"
        class="pl-4"
        @select="(path, field) => emit('select', path, field)"
      />
    </li>
    <li
      v-if="search?.trim() && nodes.length === 0"
      class="field-tree__empty text-center text-ink-dim"
    >
      {{ trans('designer.bindingPicker.noSearchResults') }}
    </li>
  </ul>
</template>

<style scoped>
.field-tree__row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 46px;
  padding: 6px;
  border-radius: 4px;
  text-align: left;
  cursor: pointer;
  font-size: 12px;
}
.field-tree__row:hover {
  background: var(--color-panel-3);
}
.field-tree__row--compact {
  min-height: 28px;
  padding: 4px 6px;
}
.field-tree__row--compact .field-tree__label {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.field-tree__row--compact .field-tree__path {
  min-width: 0;
  margin-top: 0;
}
.field-tree__row:focus-visible {
  outline: 1px solid var(--color-accent);
  outline-offset: -1px;
}
.field-tree__path {
  display: block;
  margin-top: 3px;
  color: var(--color-ink-dim);
  font-size: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.field-tree__empty {
  padding: 24px 8px;
}
</style>
