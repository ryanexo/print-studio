<script setup lang="ts">
import { useEventListener, useStyleTag, useWindowSize } from '@vueuse/core'
import { computed, inject, normalizeClass } from 'vue'

import type { PanelColumn } from '@/designer/stores/types'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { useEditorContext } from '@/designer/context/editor-context'
import { PANEL_RAIL_MIN } from '@/designer/stores/types'

import PanelColumnView from './panel-column.vue'
import { usePanelInteractions } from './use-panel-interactions'

const bem = useClassPrefix()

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

function floatingStyle(column: PanelColumn): Record<string, string> {
  const width = column.collapsed ? column.railWidth : column.width
  const sectionHeight =
    panel.drag?.columnId === column.id ? panel.drag.sectionHeight : undefined
  return {
    height: column.collapsed
      ? 'auto'
      : `${Math.min(sectionHeight ?? column.height, viewportHeight.value - 32)}px`,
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

useStyleTag(
  computed(() => {
    return panel.drag ? 'body, body * { cursor: grabbing !important; }' : ''
  }),
)

useKeyboardShortcuts([{ run: closeTransient, shortcut: 'Escape' }], {
  enabled: () => {
    return Boolean(panel.drag || panel.openGroupId)
  },
})

useEventListener(window, 'pointerdown', closeOnOutside, { capture: true })
useEventListener(window, 'blur', closeTransient)
useEventListener(window, 'resize', panel.closePopout)
useEventListener(window, 'click', interactions.captureClick, { capture: true })
</script>

<template>
  <div
    class="relative flex shrink-0 min-h-0 h-full [z-index:var(--z-index-panel-dock)] min-w-1.5"
    :class="bem('panel-dock')"
    data-panel-workspace
  >
    <panel-column-view
      v-for="presentation in presentations"
      :key="presentation.column.id"
      :column="presentation.column"
      :collapsed="presentation.collapsed"
      :width="presentation.width"
      :interactions="interactions"
    />
    <teleport :to="popupContainer?.() ?? 'body'">
      <div
        class="fixed pointer-events-none [inset:0] [z-index:var(--z-index-panel-float)]"
        :class="bem('panel-dock__floating-layer')"
      >
        <panel-column-view
          v-for="column in panel.floatingColumns"
          :key="column.id"
          :data-component="
            normalizeClass([
              [
                'panel-dock__floating',
                {
                  ['panel-dock__floating--dragging']:
                    panel.drag?.columnId === column.id,
                },
              ],
            ])
          "
          :class="[
            bem('panel-dock__floating'),
            {
              [bem('panel-dock__floating--dragging')]:
                panel.drag?.columnId === column.id,
            },
          ]"
          :style="floatingStyle(column)"
          :column="column"
          :collapsed="column.collapsed"
          :width="column.collapsed ? column.railWidth : column.width"
          :section-preview="
            panel.drag?.columnId === column.id &&
            panel.drag.sectionHeight !== undefined
          "
          :interactions="interactions"
        />
        <div
          v-if="interactions.preview.value"
          :data-component="
            normalizeClass([
              [
                'panel-dock__preview',
                {
                  ['panel-dock__preview--insertion']:
                    interactions.preview.value.insertion,
                },
              ],
            ])
          "
          class="fixed pointer-events-none"
          :class="[
            bem('panel-dock__preview'),
            {
              [bem('panel-dock__preview--insertion')]:
                interactions.preview.value.insertion,
            },
          ]"
          :style="{
            left: `${interactions.preview.value.left}px`,
            top: `${interactions.preview.value.top}px`,
            width: `${interactions.preview.value.width}px`,
            height: `${interactions.preview.value.height}px`,
          }"
        ></div>
      </div>
    </teleport>
  </div>
</template>

<style scoped>
[data-component~='panel-dock__floating'] {
  position: absolute;
  isolation: isolate;
  pointer-events: auto;
}
[data-component~='panel-dock__floating--dragging'] {
  z-index: 2;
  pointer-events: none;
  opacity: 0.6;
  outline: 1px solid var(--color-accent);
}
[data-component~='panel-dock__floating--dragging'] :deep(*) {
  pointer-events: none !important;
}
[data-component~='panel-dock__preview'] {
  z-index: 1;
  background: color-mix(in srgb, var(--color-accent) 16%, transparent);
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
[data-component~='panel-dock__preview--insertion'] {
  background: var(--color-accent);
  outline: none;
}
</style>
