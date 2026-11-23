<script setup lang="ts">
import { computed, normalizeClass } from 'vue'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import type { LayerRowApi, LayerRowData } from './layer-row-types'

import Icon from '../ui/icon.vue'
import InspectorButton from './inspector-button.vue'

/**
 * 图层面板单行：图层组行与元素行。
 * 选中 / 悬停 / 重命名等状态在行内以 computed 细粒度读取 store，
 * 将选区依赖隔离到行组件，减少选区变化时的列表渲染。
 * 交互处理器（点击 / 拖拽 / 重命名提交）由面板经 api 注入，逻辑保持单一来源。
 */
const bem = useClassPrefix()

const props = defineProps<{
  api: LayerRowApi
  dropIndicator: Record<string, string>
  filtered: boolean
  renameText: string
  renamingGroupId: null | string
  row: LayerRowData
}>()

const { elements, store: getStore } = useEditorContext()
const store = getStore()

/* ---------------- 行内细粒度状态 ---------------- */

const isSelected = computed(() => {
  const row = props.row
  return row.kind === 'group'
    ? props.api.isGroupSelected(row.group)
    : store.selection.has(row.node.id)
})
const isHovered = computed(() => {
  return (
    props.row.kind === 'element' &&
    store.selection.hoverId === props.row.node.id
  )
})
const name = computed(() => {
  const row = props.row
  return row.kind === 'group' ? row.group.name : row.node.name
})
const visible = computed(() => {
  const row = props.row
  return row.kind === 'group'
    ? store.elementGroup.isVisible(row.group.id)
    : row.node.visible
})
const locked = computed(() => {
  const row = props.row
  return row.kind === 'group'
    ? store.elementGroup.isLocked(row.group.id)
    : row.node.locked
})
const collapsed = computed(() => {
  const row = props.row
  return (
    row.kind === 'group' &&
    !props.filtered &&
    store.elementGroup.isCollapsed(row.group.id)
  )
})
const definition = computed(() => {
  const row = props.row
  return row.kind === 'element' ? elements.get(row.node.type) : undefined
})
const isRenaming = computed(() => {
  const row = props.row
  return row.kind === 'element'
    ? store.selection.renamingId === row.node.id
    : props.renamingGroupId === row.group.id
})

function toggleFlag(flag: 'locked' | 'visible'): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.execute('elementGroup.toggleFlag', row.group.id, flag)
    return
  }
  const command =
    flag === 'visible' ? 'element.toggleVisibility' : 'element.toggleLock'
  props.api.execute(command, row.node.id)
}

function select(event: MouseEvent): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.onGroupClick(event, row.group)
  } else {
    props.api.onRowClick(event, row.node)
  }
}

function startRename(): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.startRenameGroup(row.group)
  } else {
    props.api.startRename(row.node)
  }
}

function openMenu(event: MouseEvent): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.onGroupContextMenu(event, row.group)
  } else {
    props.api.onRowContextMenu(event, row.node)
  }
}
</script>

<template>
  <div
    :data-component="
      normalizeClass([['layer-row', { ['layer-row--selected']: isSelected }]])
    "
    :data-layer-id="row.kind === 'element' ? row.node.id : undefined"
    :data-layer-group-id="row.kind === 'group' ? row.group.id : undefined"
    :draggable="!filtered && !isRenaming"
    class="group flex h-9 cursor-pointer items-center gap-0.5 border-b border-edge/60 pr-1 text-xs"
    :class="[
      bem('layer-row'),
      {
        [bem('layer-row--selected')]: isSelected,
        'hover:bg-panel-3': !isSelected,
        'bg-panel-2': isHovered && !isSelected,
      },
    ]"
    :style="{
      paddingLeft: `${4 + Math.min(row.depth, 5) * 12}px`,
      ...dropIndicator,
    }"
    @click="select"
    @dblclick="startRename"
    @dragstart="api.onDragStart(row)"
    @dragend="api.clearDragState"
    @dragover="api.onDragOver($event, row)"
    @contextmenu.prevent="openMenu"
  >
    <inspector-button
      :icon="visible ? 'eye' : 'eye-off'"
      :label="
        trans(
          visible
            ? 'designer.layersPanel.hideLabel'
            : 'designer.layersPanel.showLabel',
        )
      "
      :class="{ 'text-ink-muted': !visible }"
      stop-propagation
      @click="toggleFlag('visible')"
    />
    <inspector-button
      :icon="locked ? 'lock' : 'unlock'"
      :label="
        trans(
          locked
            ? 'designer.layersPanel.unlockLabel'
            : 'designer.layersPanel.lockLabel',
        )
      "
      :class="{ 'text-accent': locked }"
      stop-propagation
      @click="toggleFlag('locked')"
    />
    <inspector-button
      v-if="row.kind === 'group' && !filtered"
      :icon="collapsed ? 'chevron-right' : 'chevron-down'"
      :label="
        trans(
          collapsed
            ? 'designer.layersPanel.expandGroupLabel'
            : 'designer.layersPanel.collapseGroupLabel',
        )
      "
      :aria-expanded="!collapsed"
      stop-propagation
      @click="api.execute('elementGroup.toggleCollapsed', row.group.id)"
    />
    <span
      class="flex size-7 shrink-0 items-center justify-center text-ink-dim"
      :title="
        row.kind === 'group'
          ? trans('designer.layersPanel.groupLabel')
          : definition?.label
      "
    >
      <icon
        v-if="row.kind === 'group'"
        :name="collapsed ? 'folder' : 'folder-open'"
        class="size-4"
      />
      <icon v-else :name="definition?.icon ?? 'dots'" class="size-4" />
    </span>
    <t-input
      v-if="isRenaming"
      :ref="api.setRenameInput"
      :model-value="renameText"
      class="min-w-0 flex-1"
      size="small"
      @update:model-value="api.updateRenameText"
      @blur="api.commitRename"
      @click="api.onRenameClick"
    />
    <button
      v-else
      data-component="layer-row__name"
      type="button"
      class="h-7 min-w-0 flex-1 cursor-pointer truncate rounded-sm px-0.5 text-left"
      :class="[
        bem('layer-row__name'),
        {
          'font-medium': isSelected || row.kind === 'group',
          'text-ink-dim': !visible && !isSelected,
        },
      ]"
      :aria-pressed="isSelected"
      :title="name"
    >
      {{ name }}
    </button>
    <inspector-button
      v-if="row.kind === 'element' && row.group"
      icon="loop"
      class="text-accent"
      :label="
        trans('designer.layersPanel.repeatGroupTitle', {
          groupName: row.group.name,
          collection:
            row.group.collection ||
            trans('designer.layersPanel.unboundCollection'),
        })
      "
      stop-propagation
      @click="store.selection.set([...row.group.elementIds])"
    />
    <inspector-button
      icon="dots"
      class="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 [&>svg]:rotate-90"
      :label="trans('designer.layersPanel.moreActionsTitle', { name })"
      aria-haspopup="menu"
      stop-propagation
      @click="openMenu"
    />
  </div>
</template>

<style scoped>
[data-component~='layer-row'] {
  content-visibility: auto;
  contain-intrinsic-size: auto 36px;
}

[data-component~='layer-row--selected'] {
  background: var(--color-selected);
  color: var(--color-on-selected);
}

[data-component~='layer-row--selected'] > :deep(button),
[data-component~='layer-row--selected'] > span {
  color: inherit;
}

[data-component~='layer-row__name']:focus-visible {
  outline: 1px solid var(--color-focus-border);
  outline-offset: -2px;
}
</style>
