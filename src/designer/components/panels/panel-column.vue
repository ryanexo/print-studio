<script setup lang="ts">
import { computed } from 'vue'

import type { PanelColumn, PanelGroup } from '@/designer/stores/types'

import { useEditorContext } from '@/designer/context/editor-context'
import {
  PANEL_RAIL_DEFAULT,
  PANEL_WIDTH_DEFAULT,
} from '@/designer/stores/types'
import Icon from '@/designer/ui/icon.vue'
import { trans } from '@/locales/runtime'

import type { PanelInteractions } from './use-panel-interactions'

import PanelGroupView from './panel-group.vue'

const props = defineProps<{
  collapsed: boolean
  column: PanelColumn
  interactions: PanelInteractions
  width: number
}>()
const panel = useEditorContext().store().panel
const groups = computed(function () {
  return props.column.groups.filter(function (group) {
    return group.panelIds.some(function (id) {
      return Boolean(panel.definitions[id])
    })
  })
})

function startColumnDrag(event: PointerEvent): void {
  props.interactions.startDrag(event, { columnId: props.column.id })
}

function resizeColumn(event: PointerEvent): void {
  const startX = event.clientX
  const startWidth = props.width
  props.interactions.startResize(event, function (next) {
    panel.resizeColumn(
      props.column.id,
      startWidth + startX - next.clientX,
      props.collapsed,
    )
  })
}

function resetWidth(): void {
  panel.resizeColumn(
    props.column.id,
    props.collapsed ? PANEL_RAIL_DEFAULT : PANEL_WIDTH_DEFAULT,
    props.collapsed,
  )
  panel.persist()
}

function resizeGroups(
  event: PointerEvent,
  group: PanelGroup,
  next: PanelGroup,
): void {
  const handle = event.currentTarget as HTMLElement
  const previousRect = handle.previousElementSibling?.getBoundingClientRect()
  const nextRect = handle.nextElementSibling?.getBoundingClientRect()
  if (!previousRect || !nextRect) {
    return
  }
  const totalHeight = previousRect.height + nextRect.height
  const startY = event.clientY
  const totalWeight = group.weight + next.weight
  props.interactions.startResize(event, function (pointer) {
    const ratio = (previousRect.height + pointer.clientY - startY) / totalHeight
    panel.resizeGroups(props.column.id, group.id, next.id, ratio, totalWeight)
  })
}

function resizeFloating(event: PointerEvent): void {
  const startX = event.clientX
  const startY = event.clientY
  const startWidth = props.column.width
  const startHeight = props.column.height
  props.interactions.startResize(event, function (next) {
    panel.resizeFloating(
      props.column.id,
      startWidth + next.clientX - startX,
      startHeight + next.clientY - startY,
    )
  })
}

function toggleColumn(): void {
  panel.toggleColumn(props.column.id)
}

function focusColumn(): void {
  if (props.column.floating) {
    panel.bringToFront(props.column.id)
  }
}
</script>

<template>
  <aside
    v-if="groups.length"
    class="panel-column"
    :class="{
      'panel-column--collapsed': collapsed,
      'panel-column--floating': column.floating,
    }"
    :style="{ width: `${width}px` }"
    :data-dock-column="column.id"
    @pointerdown.capture="focusColumn"
  >
    <div class="panel-column__bar" @pointerdown.self="startColumnDrag">
      <div
        class="panel-column__grip"
        :title="trans('designer.panelDock.moveColumnTitle')"
        @pointerdown="startColumnDrag"
      >
        <icon name="drag" class="h-3 w-3" />
      </div>
      <button
        class="panel-column__toggle"
        type="button"
        :title="
          collapsed
            ? trans('designer.panelDock.expandColumnTitle')
            : trans('designer.panelDock.collapseColumnTitle')
        "
        :aria-label="
          collapsed
            ? trans('designer.panelDock.expandColumnTitle')
            : trans('designer.panelDock.collapseColumnTitle')
        "
        :aria-expanded="!collapsed"
        @click="toggleColumn"
      >
        <icon
          name="chevron-right"
          class="h-3 w-3"
          :class="{ 'rotate-180': collapsed }"
        />
        <icon
          name="chevron-right"
          class="-ml-2 h-3 w-3"
          :class="{ 'rotate-180': collapsed }"
        />
      </button>
    </div>
    <div class="panel-column__groups">
      <template v-for="(group, index) in groups" :key="group.id">
        <panel-group-view
          :column="column"
          :group="group"
          :collapsed="collapsed"
          :icons-only="width < 76"
          :interactions="interactions"
          :style="collapsed ? undefined : { flex: `${group.weight} 1 0px` }"
        />
        <div
          v-if="!collapsed && groups[index + 1]"
          class="panel-column__row-resize"
          role="separator"
          aria-orientation="horizontal"
          :aria-label="trans('designer.panelDock.resizeGroupTitle')"
          @pointerdown="resizeGroups($event, group, groups[index + 1])"
        ></div>
      </template>
    </div>
    <div
      v-if="!column.floating"
      class="panel-column__resize"
      role="separator"
      aria-orientation="vertical"
      :aria-label="trans('designer.designerShell.resizePanelTitle')"
      :title="trans('designer.designerShell.resizePanelTitle')"
      @pointerdown="resizeColumn"
      @dblclick="resetWidth"
    ></div>
    <div
      v-if="column.floating && !collapsed"
      class="panel-column__corner"
      :title="trans('designer.panelDock.resizeFloatingTitle')"
      @pointerdown="resizeFloating"
    ></div>
  </aside>
</template>

<style scoped>
.panel-column {
  position: relative;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-height: 0;
  height: 100%;
  border-left: 1px solid var(--color-edge);
  background: var(--color-panel);
}
.panel-column--floating {
  border: 1px solid var(--color-edge-2);
  box-shadow: 0 10px 28px #0008;
}
.panel-column__bar {
  display: flex;
  align-items: center;
  height: 18px;
  flex-shrink: 0;
  background: var(--color-panel-3);
  border-bottom: 1px solid var(--color-edge);
  cursor: move;
}
.panel-column__grip {
  display: flex;
  align-items: center;
  flex: 1;
  height: 100%;
  min-width: 0;
  padding-left: 6px;
  color: var(--color-ink-dim);
}
.panel-column__toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 25px;
  height: 17px;
  flex-shrink: 0;
  cursor: pointer;
}
.panel-column__toggle:hover {
  background: var(--color-edge);
}
.panel-column__groups {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.panel-column--collapsed .panel-column__groups {
  overflow: auto;
  scrollbar-width: none;
}
.panel-column__resize {
  position: absolute;
  z-index: var(--z-index-panel-handle);
  top: 0;
  bottom: 0;
  left: -3px;
  width: 6px;
  cursor: col-resize;
}
.panel-column__resize:hover {
  background: var(--color-accent);
}
.panel-column__row-resize {
  height: 5px;
  flex-shrink: 0;
  background: var(--color-app);
  border-top: 1px solid var(--color-edge);
  border-bottom: 1px solid var(--color-edge);
  cursor: row-resize;
}
.panel-column__row-resize:hover {
  background: var(--color-accent);
}
.panel-column__corner {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 14px;
  height: 14px;
  cursor: nwse-resize;
  background: linear-gradient(135deg, transparent 60%, var(--color-edge-2) 60%);
}
</style>
