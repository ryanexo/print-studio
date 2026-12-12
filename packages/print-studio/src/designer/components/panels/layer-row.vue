<script setup lang="ts">
import { computed } from 'vue'

import type { GroupMovePlacement } from '../../../core/element-group'
import type { LayerRowApi, LayerRowData } from './layer-row-types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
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
  dropPlacement?: GroupMovePlacement
  filtered: boolean
  renameText?: string
  row: LayerRowData
}>()

const { elements, store: getStore } = useEditorContext()
const store = getStore()

/* ---------------- 行内细粒度状态 ---------------- */

const id = computed(() =>
  props.row.kind === 'group' ? props.row.group.id : props.row.node.id,
)
const isSelected = computed(() => store.selection.targetSet.has(id.value))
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
const groupLabel = computed(() => {
  const row = props.row
  return row.kind === 'group'
    ? trans(`designer.layerGroupKinds.${row.group.kind}`)
    : undefined
})
const groupIcon = computed(() => {
  const row = props.row
  if (row.kind !== 'group') {
    return undefined
  }
  switch (row.group.kind) {
    case 'followBlock':
      return 'link'
    case 'repeatGroup':
      return 'loop'
    default:
      return collapsed.value ? 'folder' : 'folder-open'
  }
})
const isolated = computed(() => store.elementGroup.isolated?.id === id.value)
const isKey = computed(() => {
  const row = props.row
  return (
    store.selection.keyId ===
    (row.kind === 'group' ? row.group.id : row.node.id)
  )
})
const isRenaming = computed(() => props.renameText !== undefined)
const inherited = computed(() => props.api.inheritedFlags(id.value))
const hiddenByLabel = computed(() => {
  const group = inherited.value?.hiddenBy
  return group === undefined
    ? undefined
    : trans('designer.layersPanel.hiddenByGroup', { group })
})
const lockedByLabel = computed(() => {
  const group = inherited.value?.lockedBy
  return group === undefined
    ? undefined
    : trans('designer.layersPanel.lockedByGroup', { group })
})
const visibilityLabel = computed(() => {
  if (!visible.value && hiddenByLabel.value) {
    return trans('designer.layersPanel.showOwnWhileInherited', {
      status: hiddenByLabel.value,
    })
  }
  return trans(
    visible.value
      ? 'designer.layersPanel.hideLabel'
      : 'designer.layersPanel.showLabel',
  )
})
const lockLabel = computed(() => {
  if (locked.value && lockedByLabel.value) {
    return trans('designer.layersPanel.unlockOwnWhileInherited', {
      status: lockedByLabel.value,
    })
  }
  return trans(
    locked.value
      ? 'designer.layersPanel.unlockLabel'
      : 'designer.layersPanel.lockLabel',
  )
})

/** 切换本行锁定开关，不自动清除父组的设置。 */
function toggleLock(): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.execute('elementGroup.toggleFlag', row.group.id, 'locked')
    return
  }
  props.api.execute('element.toggleLock', row.node.id)
}

function toggleVisibility(): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.execute('elementGroup.toggleFlag', row.group.id, 'visible')
    return
  }
  props.api.execute('element.toggleVisibility', row.node.id)
}

function openMenu(event: MouseEvent): void {
  const row = props.row
  if (row.kind === 'group') {
    props.api.onGroupContextMenu(event, row.group)
  } else {
    props.api.onRowContextMenu(event, row.node, row.key)
  }
}
</script>

<template>
  <div
    data-component="layer-row"
    :data-kind="row.kind"
    :data-depth="row.depth"
    :style="{ '--layer-depth': row.depth }"
    :data-isolated="isolated"
    :data-layer-row-key="row.key"
    :data-drop-placement="dropPlacement"
    :data-hidden="!visible || !!hiddenByLabel"
    :data-selected="isSelected"
    :data-highlighted="isHovered"
    :data-key-object="isKey"
    :data-layer-id="row.kind === 'element' ? row.node.id : undefined"
    :data-layer-group-id="row.kind === 'group' ? row.group.sourceId : undefined"
    :data-layer-key="row.kind === 'group' ? row.group.id : undefined"
    :draggable="!filtered && !isRenaming"
    class="layer-row relative flex cursor-pointer items-center border-b border-edge pe-1 text-xs"
    :class="[bem('layer-row'), { [bem('layer-row--selected')]: isSelected }]"
    @click="api.onRowClick($event, row)"
    @dragstart="api.onDragStart($event, row)"
    @dragend="api.clearDragState"
    @dragover="api.onDragOver($event, row)"
    @drop="api.onDrop($event, row)"
    @contextmenu.prevent="openMenu"
  >
    <div
      class="flex w-[31px] shrink-0 items-center justify-center self-stretch border-e border-edge"
    >
      <span
        v-if="hiddenByLabel && visible"
        data-layer-status="inherited-hidden"
        role="img"
        :aria-label="hiddenByLabel"
        :title="hiddenByLabel"
        class="inline-flex items-center justify-center text-ink-dim"
      >
        <icon name="eye-off" class="size-3.5" />
      </span>
      <inspector-button
        v-else
        class="h-6! w-[25px]!"
        data-layer-action="visibility"
        :data-pinned="!visible || isolated"
        :active="!visible || isolated"
        :icon="visible ? 'eye' : 'eye-off'"
        :label="visibilityLabel"
        stop-propagation
        @click="
          $event.altKey
            ? api.execute('elementGroup.toggleIsolation', id)
            : toggleVisibility()
        "
      />
    </div>
    <div
      class="ms-[calc(var(--layer-depth)*var(--layer-indent))] flex w-[18px] shrink-0 items-center justify-center"
    >
      <inspector-button
        v-if="row.kind === 'group' && !filtered"
        class="h-[22px]! w-[18px]! [&_svg]:size-3.5"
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
        @click="
          api.execute(
            'elementGroup.toggleCollapsed',
            row.group.id,
            $event.altKey,
          )
        "
      />
    </div>
    <span
      data-part="layer-row__kind-icon"
      class="layer-row__kind-icon relative flex size-[26px] shrink-0 items-center justify-center rounded-sm border border-edge-2 bg-panel text-ink-dim"
      :data-group-kind="row.kind === 'group' ? row.group.kind : undefined"
      :title="groupLabel ?? definition?.label"
    >
      <icon
        :name="groupIcon ?? definition?.icon ?? 'dots'"
        class="size-[17px]"
      />
      <span
        v-if="row.kind === 'group' && row.group.color"
        aria-hidden="true"
        class="absolute end-0 bottom-0 size-2 rounded-full border border-panel"
        :style="{ backgroundColor: row.group.color }"
      ></span>
    </span>
    <t-input
      v-if="isRenaming"
      :ref="api.setRenameInput"
      :model-value="renameText"
      class="min-w-0 flex-1"
      size="medium"
      @update:model-value="api.updateRenameText"
      @blur="api.commitRename()"
      @click="api.onRenameClick"
    />
    <button
      v-else
      data-component="layer-row__name"
      type="button"
      class="layer-row__name h-full min-w-0 flex-1 cursor-pointer truncate rounded-sm px-1.5 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-border"
      :class="bem('layer-row__name')"
      :aria-label="name"
      :aria-description="groupLabel ?? definition?.label"
      :aria-pressed="isSelected"
      :title="name"
      @dblclick.stop="api.startRename(row)"
    >
      {{ name }}
    </button>
    <span
      v-if="isKey"
      role="img"
      :aria-label="trans('designer.alignGrid.keyObjectLabel')"
      :title="trans('designer.alignGrid.keyObjectLabel')"
      class="me-1 flex shrink-0"
    >
      <icon name="key-object" class="size-3.5" />
    </span>
    <span
      v-if="isolated"
      class="flex h-6 w-[23px] shrink-0 items-center justify-center text-accent"
      role="img"
      :title="trans('designer.layersPanel.isolatedStatus')"
      :aria-label="trans('designer.layersPanel.isolatedStatus')"
    >
      <icon name="locate" class="size-3.5" />
    </span>
    <div class="flex shrink-0 items-center">
      <span
        v-if="lockedByLabel && !locked"
        data-layer-status="inherited-locked"
        role="img"
        :aria-label="lockedByLabel"
        :title="lockedByLabel"
        class="layer-row__action inline-flex h-6 w-[23px] items-center justify-center text-ink-dim"
        data-pinned="true"
      >
        <icon name="lock" class="size-3.5" />
      </span>
      <inspector-button
        v-else
        data-layer-action="lock"
        class="layer-row__action h-(--td-comp-size-m)! w-[23px]"
        :data-pinned="locked"
        :active="locked"
        :icon="locked ? 'lock' : 'unlock'"
        :label="lockLabel"
        stop-propagation
        @click="toggleLock"
      />
      <inspector-button
        data-layer-action="menu"
        icon="dots"
        class="layer-row__action h-(--td-comp-size-m)! w-[23px] [&>svg]:rotate-90"
        :label="trans('designer.layersPanel.moreActionsTitle', { name })"
        aria-haspopup="menu"
        stop-propagation
        @click="openMenu"
      />
    </div>
  </div>
</template>

<style scoped>
.layer-row {
  --layer-indent: clamp(0px, calc((100cqi - 157px) / var(--tree-depth)), 14px);
  --layer-height: 38px;
  block-size: var(--layer-height);
  content-visibility: auto;
  contain-intrinsic-size: auto var(--layer-height);
}

.layer-row[data-kind='group'] {
  --layer-height: 28px;
  background: var(--color-panel-2);
  border-block-end-color: var(--color-edge-2);
}

.layer-row:hover,
.layer-row[data-highlighted='true'] {
  background: var(--color-panel-3);
}

.layer-row[data-selected='true'] {
  background: var(--color-selected);
  color: var(--color-on-selected);
  font-weight: 500;
}

.layer-row[data-selected='true']:hover {
  background: var(--color-selected-hover);
}

.layer-row[data-hidden='true']:not([data-selected='true'])
  :is(.layer-row__name, .layer-row__kind-icon) {
  color: var(--color-ink-dim);
}

.layer-row[data-drop-placement]::after {
  position: absolute;
  inset-inline: calc(32px + var(--layer-depth) * var(--layer-indent)) 4px;
  z-index: 1;
  border-radius: 2px;
  pointer-events: none;
  content: '';
}

.layer-row:is(
    [data-drop-placement='above'],
    [data-drop-placement='below']
  )::after {
  block-size: 2px;
  background: var(--color-accent);
}

.layer-row[data-drop-placement='above']::after {
  inset-block-start: 0;
}

.layer-row[data-drop-placement='below']::after {
  inset-block-end: 0;
}

.layer-row[data-drop-placement='inside'] {
  background: var(--color-accent-soft);
}

.layer-row[data-drop-placement='inside']::after {
  inset-block: 1px;
  border: 1.5px dashed var(--color-accent);
}

.layer-row__kind-icon[data-group-kind] {
  block-size: 20px;
  border-color: transparent;
  background: transparent;
  color: var(--color-ink);
}

.layer-row__kind-icon[data-group-kind='followBlock'] {
  color: var(--color-follow);
}

.layer-row__kind-icon[data-group-kind='repeatGroup'] {
  color: var(--color-accent);
}

.layer-row[data-kind='group'] .layer-row__name {
  font-weight: 600;
}

/* 未激活的辅助操作在悬停和键盘聚焦时出现；显隐列始终可见。 */
@media (hover: hover) and (pointer: fine) {
  .layer-row:not(:hover, :focus-within)
    .layer-row__action:not([data-pinned='true']) {
    inline-size: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
  }
}
</style>
