<script setup lang="ts">
import { computed, normalizeClass } from 'vue'

import type { PanelColumn, PanelGroup } from '@/designer/stores/types'

import { mergeStudioParts } from '@/composables/studio-part-attrs'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { clamp } from '@/core/units'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import {
  PANEL_GROUP_HEIGHT_MIN,
  PANEL_RAIL_DEFAULT,
  PANEL_WIDTH_DEFAULT,
} from '@/designer/stores/types'
import { trans } from '@/locales/runtime'

import type { PanelInteractions } from './use-panel-interactions'

import InspectorButton from './inspector-button.vue'
import PanelGroupView from './panel-group.vue'

defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()

const props = defineProps<{
  collapsed: boolean
  column: PanelColumn
  interactions: PanelInteractions
  sectionPreview?: boolean
  width: number
}>()
const { commands, store } = useEditorContext()
const { panel } = store()
const groups = computed(() => {
  return props.column.groups.filter((group) => {
    return group.panelIds.some((id) => {
      return Boolean(panel.definitions[id])
    })
  })
})
const expandedGroups = computed(() => {
  return groups.value.filter((group) => !group.collapsed)
})
const hasFlexibleGroup = computed(() => {
  return expandedGroups.value.some((group) => {
    return group.height === undefined && !usesContentHeight(group)
  })
})
const allContentSized = computed(() => {
  return expandedGroups.value.every(usesContentHeight)
})

function usesContentHeight(group: PanelGroup): boolean {
  return (
    !props.sectionPreview &&
    group.height === undefined &&
    groups.value.length > 1 &&
    group.panelIds.every((id) => {
      const definition = panel.definitions[id]
      return !definition || definition.sizing === 'content'
    })
  )
}

function groupFlex(group: PanelGroup): string | undefined {
  if (props.collapsed) {
    return undefined
  }
  if (group.collapsed) {
    return '0 0 auto'
  }
  if (props.sectionPreview || expandedGroups.value.length === 1) {
    return '1 0 0px'
  }
  if (group.height !== undefined) {
    return `${hasFlexibleGroup.value ? 0 : 1} 1 ${group.height}px`
  }
  if (usesContentHeight(group)) {
    return allContentSized.value ? '1 1 auto' : '0 1 auto'
  }
  return `${group.weight} 1 0px`
}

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

function resizeGroups(event: PointerEvent, group: PanelGroup): void {
  const handle = event.currentTarget as HTMLElement
  const previousRect = handle.previousElementSibling?.getBoundingClientRect()
  const neighbor = neighboringExpandedGroup(group)
  if (!previousRect || !neighbor) {
    return
  }
  const neighborElement = Array.from(handle.parentElement?.children ?? []).find(
    (element) => element.getAttribute('data-dock-group') === neighbor.id,
  )
  const neighborRect = neighborElement?.getBoundingClientRect()
  if (!neighborRect) {
    return
  }

  const startY = event.clientY
  const totalHeight = Math.round(previousRect.height + neighborRect.height)
  const groupMin = Math.min(
    PANEL_GROUP_HEIGHT_MIN,
    Math.floor(previousRect.height),
  )
  const neighborMin = Math.min(
    PANEL_GROUP_HEIGHT_MIN,
    Math.floor(neighborRect.height),
  )

  props.interactions.startResize(event, (pointer) => {
    const height = previousRect.height + pointer.clientY - startY
    const groupHeight = clamp(
      Math.round(height),
      groupMin,
      totalHeight - neighborMin,
    )
    panel.resizeGroups(props.column.id, {
      [group.id]: groupHeight,
      [neighbor.id]: totalHeight - groupHeight,
    })
  })
}

function neighboringExpandedGroup(group: PanelGroup): PanelGroup | undefined {
  const index = expandedGroups.value.indexOf(group)
  return expandedGroups.value[index + 1] ?? expandedGroups.value[index - 1]
}

function resetGroupHeight(group: PanelGroup): void {
  const neighbor = neighboringExpandedGroup(group)
  const heights: Record<string, null> = { [group.id]: null }
  if (neighbor) {
    heights[neighbor.id] = null
  }
  panel.resizeGroups(props.column.id, heights)
  panel.persist()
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
    data-test-part="panel-column"
    v-bind="$attrs"
    :data-component="
      mergeStudioParts(
        $attrs['data-component'],
        normalizeClass([
          [
            {
              ['panel-column--collapsed']: collapsed,
              ['panel-column--floating']: column.floating,
            },
          ],
        ]),
      )
    "
    class="relative flex flex-col shrink-0 min-h-0 h-full border-l border-edge bg-panel"
    :class="[
      bem('panel-column'),
      {
        [bem('panel-column--collapsed')]: collapsed,
        [bem('panel-column--floating')]: column.floating,
      },
    ]"
    :style="{ width: `${width}px` }"
    :data-dock-column="column.id"
    :data-dock-collapsed="collapsed"
    @pointerdown.capture="focusColumn"
  >
    <div
      v-if="!sectionPreview"
      data-test-part="panel-column__bar"
      class="flex items-center shrink-0 bg-panel border-b border-edge cursor-move"
      :class="[
        bem('panel-column__bar'),
        collapsed ? 'h-4.5' : 'h-10 px-2 gap-1',
      ]"
      @pointerdown.self="startColumnDrag"
    >
      <div
        data-test-part="panel-column__grip"
        class="flex items-center flex-1 h-full min-w-0 text-ink-dim pl-1.5"
        :class="bem('panel-column__grip')"
        :title="trans('designer.panelDock.moveColumnTitle')"
        @pointerdown="startColumnDrag"
      >
        <template v-if="!collapsed">
          <icon name="grid" class="h-4 w-4 shrink-0 text-accent" />
          <span class="ml-2 truncate text-xs font-semibold text-ink">
            {{ trans('designer.controlPanel.panelTitle') }}
          </span>
        </template>
        <icon v-else name="drag" class="h-3 w-3" />
      </div>
      <inspector-button
        v-if="!collapsed"
        v-show="commands.has('file.templateLibrary')"
        icon="template"
        :label="trans('designer.templateLibrary.menuItem')"
        @click="commands.dispatch('file.templateLibrary')"
      />
      <button
        data-component="panel-column__toggle"
        class="flex items-center justify-center shrink-0 cursor-pointer rounded-sm hover:bg-panel-3"
        :class="[
          bem('panel-column__toggle'),
          collapsed ? 'h-4.25 w-6.25' : 'size-7 text-ink-dim',
        ]"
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
      data-component="panel-column__groups"
      class="flex flex-col flex-1 min-h-0 overflow-y-auto"
      :class="[
        bem('panel-column__groups'),
        { 'gap-0.5 bg-app p-1.5': !collapsed && !sectionPreview },
      ]"
    >
      <template v-for="group in groups" :key="group.id">
        <panel-group-view
          :data-component="
            normalizeClass([
              {
                ['panel-column__content-sized']:
                  !collapsed &&
                  !group.collapsed &&
                  expandedGroups.length > 1 &&
                  usesContentHeight(group) &&
                  !allContentSized,
              },
            ])
          "
          :column="column"
          :group="group"
          :collapsed="collapsed"
          :icons-only="width < 76"
          :interactions="interactions"
          :class="{
            [bem('panel-column__content-sized')]:
              !collapsed &&
              !group.collapsed &&
              expandedGroups.length > 1 &&
              usesContentHeight(group) &&
              !allContentSized,
          }"
          :style="{
            flex: groupFlex(group),
          }"
        />
        <div
          v-if="
            !collapsed &&
            !sectionPreview &&
            !group.collapsed &&
            expandedGroups.length > 1
          "
          data-test-part="panel-column__row-resize"
          class="flex h-1.5 shrink-0 cursor-row-resize touch-none items-center justify-center before:h-px before:w-6 before:rounded-full before:bg-edge-2 hover:bg-accent-soft hover:before:bg-accent"
          :class="bem('panel-column__row-resize')"
          role="separator"
          aria-orientation="horizontal"
          :aria-label="trans('designer.panelDock.resizeGroupTitle')"
          :title="trans('designer.panelDock.resizeGroupTitle')"
          @pointerdown="resizeGroups($event, group)"
          @dblclick="resetGroupHeight(group)"
        ></div>
      </template>
    </div>
    <div
      v-if="!column.floating"
      class="absolute [z-index:var(--z-index-panel-handle)] top-0 bottom-0 -left-0.75 w-1.5 cursor-col-resize hover:bg-accent"
      :class="bem('panel-column__resize')"
      role="separator"
      aria-orientation="vertical"
      :aria-label="trans('designer.designerShell.resizePanelTitle')"
      :title="trans('designer.designerShell.resizePanelTitle')"
      @pointerdown="resizeColumn"
      @dblclick="resetWidth"
    ></div>
    <div
      v-if="column.floating && !collapsed && !sectionPreview"
      data-test-part="panel-column__corner"
      class="absolute right-0 bottom-0 w-3.5 h-3.5 [cursor:nwse-resize] [background:linear-gradient(135deg,_transparent_60%,_var(--color-edge-2)_60%)]"
      :class="bem('panel-column__corner')"
      :title="trans('designer.panelDock.resizeFloatingTitle')"
      @pointerdown="resizeFloating"
    ></div>
  </aside>
</template>

<style scoped>
[data-component~='panel-column__content-sized'] {
  max-height: max(108px, 40%);
}

[data-component~='panel-column__toggle']:focus-visible {
  outline: 1px solid var(--color-focus-border);
  outline-offset: -1px;
}

[data-component~='panel-column--floating'] {
  border: 1px solid var(--color-edge-2);
  box-shadow: 0 10px 28px var(--color-shadow);
}

[data-component~='panel-column--collapsed']
  [data-component~='panel-column__groups'] {
  overflow: auto;
  scrollbar-width: none;
}
</style>
