<script setup lang="ts">
import { computed, reactive, watch } from 'vue'

import type { DataSource, DataSourceField, SchemaFieldType } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { sourceAsField } from '../../../core/data-source'
import { trans } from '../../../locales/runtime'
import Icon from '../ui/icon.vue'

interface TreeNode {
  field: DataSourceField
  path: string
}

const bem = useClassPrefix()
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
        data-test-part="field-tree__row"
        data-component="field-tree__row"
        :data-compact="compact"
        type="button"
        class="flex items-center gap-2 w-full rounded text-left cursor-pointer text-xs min-h-11.5 p-1.5 focus-visible:[outline:1px_solid_var(--color-accent)] focus-visible:[outline-offset:-1px] hover:bg-panel-3"
        :class="[
          bem('field-tree__row'),
          {
            'bg-accent/15 text-accent': selected === node.path,
            [bem('field-tree__row--compact')]: compact,
          },
        ]"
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
        <span
          data-component="field-tree__label"
          class="min-w-0 flex-1 truncate text-ink"
          :class="bem('field-tree__label')"
        >
          <span :class="bem('field-tree__name')">
            {{ node.field.label || node.field.name }}
          </span>
          <span
            data-component="field-tree__path"
            class="block text-ink-dim text-caption overflow-hidden text-ellipsis mt-0.75"
            :class="bem('field-tree__path')"
          >
            {{ node.path }}
          </span>
        </span>
        <span
          v-if="node.field.type === 'array'"
          class="shrink-0 rounded-sm bg-accent/15 px-1 text-micro text-accent"
        >
          {{ trans('designer.fieldTree.array') }}
        </span>
        <span
          v-else
          class="shrink-0 rounded-sm bg-(--td-bg-color-specialcomponent) px-1.5 py-0.5 text-micro text-ink-dim"
        >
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
      class="text-center text-ink-dim [padding:24px_8px]"
      :class="bem('field-tree__empty')"
    >
      {{ trans('designer.bindingPicker.noSearchResults') }}
    </li>
  </ul>
</template>

<style scoped>
:global(
  :root[theme-mode='light']
    [data-component='field-tree__row'][aria-pressed='true']
) {
  background: var(--color-selected);
  color: var(--color-on-selected);
}
[data-component='field-tree__row'][data-compact='true'] {
  min-height: 28px;
  padding: 4px 6px;
}
[data-component='field-tree__row'][data-compact='true']
  [data-component='field-tree__label'] {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
[data-component='field-tree__row'][data-compact='true']
  [data-component='field-tree__path'] {
  min-width: 0;
  margin-top: 0;
}
</style>
