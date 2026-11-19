<script setup lang="ts">
import { computed } from 'vue'

import type { PanelColumn, PanelGroup } from '@/designer/stores/types'

import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  PANEL_RAIL_DEFAULT,
  PANEL_WIDTH_DEFAULT,
} from '@/designer/stores/types'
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
const groups = computed(() => {
  return props.column.groups.filter((group) => {
    return group.panelIds.some((id) => {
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
  props.interactions.startResize(event, (next) => {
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
  props.interactions.startResize(event, (pointer) => {
    const ratio = (previousRect.height + pointer.clientY - startY) / totalHeight
    panel.resizeGroups(props.column.id, group.id, next.id, ratio, totalWeight)
  })
}

function resizeFloating(event: PointerEvent): void {
  const startX = event.clientX
  const startY = event.clientY
  const startWidth = props.column.width
  const startHeight = props.column.height
  props.interactions.startResize(event, (next) => {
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
    class="panel-column relative flex flex-col shrink-0 min-h-0 h-full border-l border-edge bg-panel"
    :class="{
      'panel-column--collapsed': collapsed,
      'panel-column--floating': column.floating,
    }"
    :style="{ width: `${width}px` }"
    :data-dock-column="column.id"
    @pointerdown.capture="focusColumn"
  >
    <div
      class="panel-column__bar flex items-center shrink-0 bg-panel-3 border-b border-edge h-4.5 cursor-move"
      @pointerdown.self="startColumnDrag"
    >
      <div
        class="panel-column__grip flex items-center flex-1 h-full min-w-0 text-ink-dim pl-1.5"
        :title="trans('designer.panelDock.moveColumnTitle')"
        @pointerdown="startColumnDrag"
      >
        <icon name="drag" class="h-3 w-3" />
      </div>
      <button
        class="panel-column__toggle flex items-center justify-center shrink-0 cursor-pointer w-6.25 h-4.25 hover:bg-edge"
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
    <div
      class="panel-column__groups flex flex-col flex-1 min-h-0 overflow-hidden"
    >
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
          class="panel-column__row-resize shrink-0 bg-app border-t border-edge border-b border-edge h-1.25 cursor-row-resize hover:bg-accent"
          role="separator"
          aria-orientation="horizontal"
          :aria-label="trans('designer.panelDock.resizeGroupTitle')"
          @pointerdown="resizeGroups($event, group, groups[index + 1])"
        ></div>
      </template>
    </div>
    <div
      v-if="!column.floating"
      class="panel-column__resize absolute [z-index:var(--z-index-panel-handle)] top-0 bottom-0 -left-0.75 w-1.5 cursor-col-resize hover:bg-accent"
      role="separator"
      aria-orientation="vertical"
      :aria-label="trans('designer.designerShell.resizePanelTitle')"
      :title="trans('designer.designerShell.resizePanelTitle')"
      @pointerdown="resizeColumn"
      @dblclick="resetWidth"
    ></div>
    <div
      v-if="column.floating && !collapsed"
      class="panel-column__corner absolute right-0 bottom-0 w-3.5 h-3.5 [cursor:nwse-resize] [background:linear-gradient(135deg,_transparent_60%,_var(--color-edge-2)_60%)]"
      :title="trans('designer.panelDock.resizeFloatingTitle')"
      @pointerdown="resizeFloating"
    ></div>
  </aside>
</template>

<style scoped>
.panel-column--floating {
  border: 1px solid var(--color-edge-2);
  box-shadow: 0 10px 28px var(--color-shadow);
}

.panel-column--collapsed .panel-column__groups {
  overflow: auto;
  scrollbar-width: none;
}
</style>
