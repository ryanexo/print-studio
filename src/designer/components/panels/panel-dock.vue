<script setup lang="ts">
import { useEventListener, useWindowSize } from '@vueuse/core'
import { computed, inject } from 'vue'

import type { PanelColumn } from '@/designer/stores/types'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { useEditorContext } from '@/designer/context/editor-context'
import { PANEL_RAIL_MIN } from '@/designer/stores/types'

import PanelColumnView from './panel-column.vue'
import { usePanelInteractions } from './use-panel-interactions'

const panel = useEditorContext().store().panel
const popupContainer = inject(PopupContainerKey, undefined)
const interactions = usePanelInteractions(useEditorContext().store())
const { height: viewportHeight, width: viewportWidth } = useWindowSize()
const presentations = computed(() => {
  let remaining = Math.max(36, viewportWidth.value - 460)
  return [...panel.dockedColumns]
    .reverse()
    .map((column) => {
      const visible = column.groups.some((group) => {
        return group.panelIds.some((id) => {
          return Boolean(panel.definitions[id])
        })
      })
      const collapsed = column.collapsed || column.width > remaining
      let width = column.width
      if (collapsed) {
        width = viewportWidth.value < 1100 ? PANEL_RAIL_MIN : column.railWidth
      }
      if (visible) {
        remaining -= width
      }
      return { collapsed, column, width }
    })
    .reverse()
})

useKeyboardShortcuts([{ run: closeTransient, shortcut: 'Escape' }], {
  enabled: function () {
    return Boolean(panel.drag || panel.openGroupId)
  },
})

useEventListener(window, 'pointerdown', closeOnOutside, { capture: true })
useEventListener(window, 'blur', closeTransient)
useEventListener(window, 'resize', panel.closePopout)
useEventListener(window, 'click', interactions.captureClick, { capture: true })

function floatingStyle(column: PanelColumn): Record<string, string> {
  const width = column.collapsed ? column.railWidth : column.width
  return {
    height: column.collapsed
      ? 'auto'
      : `${Math.min(column.height, viewportHeight.value - 32)}px`,
    left: `${Math.max(0, Math.min(column.x, viewportWidth.value - width))}px`,
    top: `${Math.max(0, Math.min(column.y, viewportHeight.value - 180))}px`,
  }
}

function closeOnOutside(event: PointerEvent): void {
  if (
    event.target instanceof Element &&
    !event.target.closest('[data-panel-surface], [data-dock-tab]')
  ) {
    panel.closePopout()
  }
}

function closeTransient(): void {
  interactions.cancel()
  panel.closePopout()
}
</script>

<template>
  <div class="panel-dock" data-panel-workspace>
    <panel-column-view
      v-for="presentation in presentations"
      :key="presentation.column.id"
      :column="presentation.column"
      :collapsed="presentation.collapsed"
      :width="presentation.width"
      :interactions="interactions"
    />
    <teleport :to="popupContainer?.() ?? 'body'">
      <div class="panel-dock__floating-layer">
        <panel-column-view
          v-for="column in panel.floatingColumns"
          :key="column.id"
          class="panel-dock__floating"
          :class="{
            'panel-dock__floating--dragging':
              panel.drag?.columnId === column.id,
          }"
          :style="floatingStyle(column)"
          :column="column"
          :collapsed="column.collapsed"
          :width="column.collapsed ? column.railWidth : column.width"
          :interactions="interactions"
        />
      </div>
      <div
        v-if="interactions.preview.value"
        class="panel-dock__preview"
        :class="{
          'panel-dock__preview--insertion':
            interactions.preview.value.insertion,
        }"
        :style="{
          left: `${interactions.preview.value.left}px`,
          top: `${interactions.preview.value.top}px`,
          width: `${interactions.preview.value.width}px`,
          height: `${interactions.preview.value.height}px`,
        }"
      ></div>
    </teleport>
  </div>
</template>

<style scoped>
.panel-dock {
  position: relative;
  z-index: var(--z-index-panel-dock);
  display: flex;
  flex-shrink: 0;
  min-height: 0;
  min-width: 6px;
  height: 100%;
}
.panel-dock__floating-layer {
  position: fixed;
  inset: 0;
  z-index: var(--z-index-panel-float);
  pointer-events: none;
}
.panel-dock__floating {
  position: absolute;
  isolation: isolate;
  pointer-events: auto;
}
.panel-dock__floating--dragging {
  z-index: 1;
  pointer-events: none;
  opacity: 0.9;
  outline: 1px solid var(--color-accent);
}
:global(body:has(.panel-dock__floating--dragging)),
:global(body:has(.panel-dock__floating--dragging) *) {
  cursor: grabbing !important;
}
.panel-dock__floating--dragging :deep(*) {
  pointer-events: none !important;
}
.panel-dock__preview {
  position: fixed;
  z-index: calc(var(--z-index-panel-float) + 3);
  pointer-events: none;
  background: var(--color-accent-soft);
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
.panel-dock__preview--insertion {
  background: var(--color-accent);
  outline: none;
}
</style>
