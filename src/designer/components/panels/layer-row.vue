<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { getEditorElements } from '@/designer/services/editor-resources'
import { trans } from '@/locales/runtime'

import type { LayerRowApi, LayerRowData } from './layer-row-types'

import Icon from '../ui/icon.vue'

/**
 * 图层面板单行：图层组行与元素行。
 * 选中 / 悬停 / 重命名等状态在行内以 computed 细粒度读取 store，
 * 将选区依赖隔离到行组件，减少选区变化时的列表渲染。
 * 交互处理器（点击 / 拖拽 / 重命名提交）由面板经 api 注入，逻辑保持单一来源。
 */
const props = defineProps<{
  api: LayerRowApi
  dropIndicator: Record<string, string>
  renameText: string
  renamingGroupId: null | string
  row: LayerRowData
}>()

const store = useEditorContext().store()

/* ---------------- 行内细粒度状态 ---------------- */

const isSelected = computed(() => {
  return props.row.kind === 'element' && store.selection.has(props.row.node.id)
})

const isHovered = computed(() => {
  return (
    props.row.kind === 'element' &&
    store.selection.hoverId === props.row.node.id &&
    !store.selection.has(props.row.node.id)
  )
})

const isRenaming = computed(() => {
  return props.row.kind === 'element'
    ? store.selection.renamingId === props.row.node.id
    : props.renamingGroupId === props.row.group.id
})

const isGroupSelected = computed(() => {
  if (props.row.kind !== 'group') {
    return false
  }

  return props.api.isGroupSelected(props.row.group)
})

const rowClasses = computed(() => {
  const classes: string[] = []
  if (isSelected.value) {
    classes.push('bg-accent-soft')
  }
  if (isHovered.value) {
    classes.push('bg-panel-2')
  }
  return classes
})

function definitionIcon(type: string): string {
  return getEditorElements(store).get(type)?.icon ?? 'dots'
}

function rowIndentStyle(): Record<string, string> {
  return { paddingLeft: `${8 + props.row.depth * 14}px` }
}
</script>

<template>
  <!-- 图层组行 -->
  <div
    v-if="row.kind === 'group'"
    :data-layer-group-id="row.group.id"
    draggable="true"
    class="layers-panel__row group flex cursor-pointer items-center gap-1 border-b border-edge/40 py-1 pr-2 text-compact font-medium"
    :class="isGroupSelected ? ['bg-accent-soft'] : ['hover:bg-panel-2']"
    :style="{ ...rowIndentStyle(), ...dropIndicator }"
    @click="api.onGroupClick($event, row.group)"
    @dblclick="api.startRenameGroup(row.group)"
    @dragstart="api.onDragStart(row)"
    @dragend="api.clearDragState"
    @dragover="api.onDragOver($event, row)"
    @contextmenu.prevent="api.onGroupContextMenu($event, row.group)"
  >
    <t-button
      variant="text"
      shape="square"
      size="small"
      class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
      :class="{
        'text-ink': store.elementGroup.isVisible(row.group.id),
        'text-ink-dim/40': !store.elementGroup.isVisible(row.group.id),
      }"
      :title="
        store.elementGroup.isVisible(row.group.id)
          ? trans('designer.layersPanel.hideLabel')
          : trans('designer.layersPanel.showLabel')
      "
      @click.stop="
        api.execute('elementGroup.toggleFlag', row.group.id, 'visible')
      "
    >
      <icon
        :name="store.elementGroup.isVisible(row.group.id) ? 'eye' : 'eye-off'"
        class="mx-auto h-3.5 w-3.5"
      />
    </t-button>
    <t-button
      variant="text"
      shape="square"
      size="small"
      class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
      :class="{
        'text-accent': store.elementGroup.isLocked(row.group.id),
      }"
      :title="
        store.elementGroup.isLocked(row.group.id)
          ? trans('designer.layersPanel.unlockLabel')
          : trans('designer.layersPanel.lockLabel')
      "
      @click.stop="
        api.execute('elementGroup.toggleFlag', row.group.id, 'locked')
      "
    >
      <icon
        :name="store.elementGroup.isLocked(row.group.id) ? 'lock' : 'unlock'"
        class="mx-auto h-3.5 w-3.5"
      />
    </t-button>
    <t-button
      variant="text"
      shape="square"
      size="small"
      class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
      :title="
        store.elementGroup.isCollapsed(row.group.id)
          ? trans('designer.layersPanel.expandGroupLabel')
          : trans('designer.layersPanel.collapseGroupLabel')
      "
      @click.stop="api.execute('elementGroup.toggleCollapsed', row.group.id)"
    >
      <icon
        :name="
          store.elementGroup.isCollapsed(row.group.id)
            ? 'chevron-right'
            : 'chevron-down'
        "
        class="mx-auto h-3.5 w-3.5"
      />
    </t-button>
    <icon
      :name="
        store.elementGroup.isCollapsed(row.group.id) ? 'folder' : 'folder-open'
      "
      class="h-3.5 w-3.5 shrink-0 text-accent/85"
    />
    <t-input
      v-if="isRenaming"
      :ref="api.setRenameInput"
      :model-value="renameText"
      class="min-w-0 flex-1"
      @update:model-value="api.updateRenameText"
      @blur="api.commitRename"
      @click="api.onRenameClick"
    />
    <span v-else class="min-w-0 flex-1 truncate">
      {{ row.group.name }}
    </span>
    <span class="shrink-0 text-micro text-ink-dim/60">
      {{
        trans('designer.layersPanel.groupMemberCount', {
          count: row.group.elementIds.length,
        })
      }}
    </span>
  </div>

  <!-- 元素行 -->
  <div
    v-else
    :data-layer-id="row.node.id"
    draggable="true"
    class="layers-panel__row group flex cursor-pointer items-center gap-1 border-b border-edge/40 py-1 pr-2 text-compact"
    :class="[...(isSelected ? [] : ['hover:bg-panel-2']), ...rowClasses]"
    :style="{ ...rowIndentStyle(), ...dropIndicator }"
    @click="api.onRowClick($event, row.node)"
    @dblclick="api.startRename(row.node)"
    @dragstart="api.onDragStart(row)"
    @dragend="api.clearDragState"
    @dragover="api.onDragOver($event, row)"
    @contextmenu.prevent="api.onRowContextMenu($event, row.node)"
  >
    <t-button
      variant="text"
      shape="square"
      size="small"
      class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
      :class="{
        'text-ink': row.node.visible,
        'text-ink-dim/40': !row.node.visible,
      }"
      :title="
        row.node.visible
          ? trans('designer.layersPanel.hideLabel')
          : trans('designer.layersPanel.showLabel')
      "
      @click.stop="api.execute('element.toggleVisibility', row.node.id)"
    >
      <icon
        :name="row.node.visible ? 'eye' : 'eye-off'"
        class="mx-auto h-3.5 w-3.5"
      />
    </t-button>
    <t-button
      variant="text"
      shape="square"
      size="small"
      class="h-5 w-5 shrink-0 rounded-sm text-ink-dim hover:text-ink"
      :class="{ 'text-accent': row.node.locked }"
      :title="
        row.node.locked
          ? trans('designer.layersPanel.unlockLabel')
          : trans('designer.layersPanel.lockLabel')
      "
      @click.stop="api.execute('element.toggleLock', row.node.id)"
    >
      <icon
        :name="row.node.locked ? 'lock' : 'unlock'"
        class="mx-auto h-3.5 w-3.5"
      />
    </t-button>
    <icon
      :name="definitionIcon(row.node.type)"
      class="h-3.5 w-3.5 shrink-0 text-ink-dim"
    />
    <!-- 循环区块成员标记：点击选中整个区块 -->
    <t-button
      v-if="row.group"
      variant="text"
      shape="square"
      size="small"
      type="button"
      class="h-5 w-5 shrink-0 rounded-sm text-accent/85 hover:bg-panel-3"
      :title="
        trans('designer.layersPanel.repeatGroupTitle', {
          groupName: row.group.name,
          collection:
            row.group.collection ||
            trans('designer.layersPanel.unboundCollection'),
        })
      "
      @click.stop="store.selection.set([...row.group.elementIds])"
    >
      <icon name="loop" class="mx-auto h-3.5 w-3.5" />
    </t-button>
    <t-input
      v-if="isRenaming"
      :ref="api.setRenameInput"
      :model-value="renameText"
      class="min-w-0 flex-1"
      @update:model-value="api.updateRenameText"
      @blur="api.commitRename"
      @click="api.onRenameClick"
    />
    <span
      v-else
      class="min-w-0 flex-1 truncate"
      :class="{ 'italic text-ink-dim/60': !row.node.visible }"
    >
      {{ row.node.name }}
    </span>
    <span v-if="row.node.locked" class="shrink-0 text-micro text-ink-dim/60">
      {{ trans('designer.layersPanel.lockLabel') }}
    </span>
  </div>
</template>

<style scoped>
/*
 * 图层列表可达数百行且远超视口高度：视口外行跳过样式 / 布局 / 绘制管线，
 * 避免选区高频更新时的固定渲染开销。行高统一（约 28px）作为占位估算值。
 */
.layers-panel__row {
  content-visibility: auto;
  contain-intrinsic-size: auto 28px;
}
</style>
