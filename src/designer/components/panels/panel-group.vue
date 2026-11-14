<script setup lang="ts">
import { useWindowSize } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { PanelColumn, PanelGroup } from '@/designer/stores/types'

import { ErrorBoundary } from '@/components/error-fallback'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { describeError } from '@/core/errors'
import Icon from '@/designer/components/ui/icon.vue'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import type { PanelInteractions } from './use-panel-interactions'

import FallbackBlock from '../ui/fallback-block.vue'

const props = defineProps<{
  collapsed: boolean
  column: PanelColumn
  group: PanelGroup
  iconsOnly: boolean
  interactions: PanelInteractions
}>()
const ctx = useEditorContext()
const panel = ctx.store().panel
const root = ref<HTMLElement | null>(null)
const { height: viewportHeight, width: viewportWidth } = useWindowSize()
const panels = computed(() => {
  return props.group.panelIds.flatMap((id) => {
    const definition = panel.definitions[id]
    return definition ? [definition] : []
  })
})
const activeId = computed(() => {
  return panels.value.some((definition) => {
    return definition.id === props.group.activeId
  })
    ? props.group.activeId
    : panels.value[0]?.id
})
const isOpen = computed(() => {
  return props.collapsed && panel.openGroupId === props.group.id
})
const popoutStyle = computed(() => {
  if (!isOpen.value || !root.value) {
    return {}
  }
  const rect = root.value.getBoundingClientRect()
  const width = Math.min(props.column.width, viewportWidth.value - 16)
  const height = Math.min(540, viewportHeight.value - 48)
  let left = rect.left - width
  if (left < 8) {
    left = Math.min(rect.right, viewportWidth.value - width - 8)
  }
  return {
    height: `${height}px`,
    left: `${Math.max(8, left)}px`,
    top: `${Math.max(8, Math.min(rect.top, viewportHeight.value - height - 8))}px`,
    width: `${width}px`,
  }
})

useKeyboardShortcuts(
  [
    {
      run: navigateTabs,
      shortcut: [
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ],
    },
  ],
  {
    filter: function (event) {
      return (
        event.target instanceof Element && event.target.matches('[role="tab"]')
      )
    },
    target: root,
  },
)

function navigateTabs(event: KeyboardEvent): void {
  const current = panels.value.findIndex((definition) => {
    return definition.id === activeId.value
  })
  let next = current
  if (event.key === 'Home') {
    next = 0
  } else if (event.key === 'End') {
    next = panels.value.length - 1
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    next = (current + panels.value.length - 1) % panels.value.length
  } else {
    next = (current + 1) % panels.value.length
  }
  const definition = panels.value[next]
  if (!definition) {
    return
  }
  panel.activate(
    props.group.id,
    definition.id,
    props.collapsed && !isOpen.value,
  )
  const buttons =
    root.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  const button = Array.from(buttons ?? []).find((element) => {
    return (
      element.dataset.dockTab === definition.id && element.offsetParent !== null
    )
  })
  button?.focus()
}

function activate(id: string): void {
  panel.activate(props.group.id, id, props.collapsed)
}

function startTabDrag(event: PointerEvent, panelId: string): void {
  props.interactions.startDrag(event, {
    columnId: props.column.id,
    groupId: props.group.id,
    panelId,
  })
}

function startGroupDrag(event: PointerEvent): void {
  props.interactions.startDrag(event, {
    columnId: props.column.id,
    groupId: props.group.id,
  })
}

function dockGroup(): void {
  panel.movePanels(
    { columnId: props.column.id, groupId: props.group.id },
    { placement: 'after' },
  )
}
</script>

<template>
  <section
    v-if="panels.length"
    ref="root"
    class="panel-group"
    :class="{ 'panel-group--collapsed': collapsed }"
    :data-dock-group="group.id"
  >
    <div
      v-if="collapsed"
      class="panel-group__rail"
      role="tablist"
      aria-orientation="vertical"
    >
      <button
        v-for="definition in panels"
        :key="definition.id"
        class="panel-group__rail-tab"
        :class="{
          'panel-group__rail-tab--active': isOpen && activeId === definition.id,
        }"
        type="button"
        role="tab"
        :data-dock-tab="definition.id"
        :title="definition.title()"
        :aria-label="definition.title()"
        :aria-selected="isOpen && activeId === definition.id"
        :aria-expanded="isOpen && activeId === definition.id"
        :tabindex="activeId === definition.id ? 0 : -1"
        @pointerdown.stop="startTabDrag($event, definition.id)"
        @click="activate(definition.id)"
      >
        <icon :name="definition.icon" class="h-4 w-4 shrink-0" />
        <span v-if="!iconsOnly" class="panel-group__label">
          {{ definition.title() }}
        </span>
      </button>
    </div>
    <div
      v-if="!collapsed || isOpen"
      class="panel-group__surface"
      :class="{ 'panel-group__surface--popout': collapsed }"
      :style="collapsed ? popoutStyle : undefined"
      data-panel-surface
    >
      <header class="panel-group__header" @pointerdown.self="startGroupDrag">
        <div class="panel-group__tabs" role="tablist">
          <button
            v-for="definition in panels"
            :id="`panel-tab-${group.id}-${definition.id}`"
            :key="definition.id"
            type="button"
            role="tab"
            class="panel-group__tab"
            :class="{ 'panel-group__tab--active': activeId === definition.id }"
            :data-dock-tab="definition.id"
            :title="definition.title()"
            :aria-selected="activeId === definition.id"
            :aria-controls="`panel-content-${group.id}-${definition.id}`"
            :tabindex="activeId === definition.id ? 0 : -1"
            @pointerdown.stop="startTabDrag($event, definition.id)"
            @click="panel.activate(group.id, definition.id)"
          >
            <icon :name="definition.icon" class="h-3.5 w-3.5 shrink-0" />
            {{ definition.title() }}
          </button>
        </div>
        <div
          class="panel-group__grip"
          :title="trans('designer.panelDock.moveGroupTitle')"
          @pointerdown="startGroupDrag"
        >
          <icon name="drag" class="h-3 w-3" />
        </div>
        <button
          v-if="column.floating"
          class="panel-group__button"
          type="button"
          :title="trans('designer.panelFrame.dockTitle')"
          :aria-label="trans('designer.panelFrame.dockTitle')"
          @click="dockGroup"
        >
          <icon name="panel-dock" class="h-3.5 w-3.5" />
        </button>
        <button
          v-if="collapsed"
          class="panel-group__button"
          type="button"
          :title="trans('designer.panelDock.closeTitle')"
          :aria-label="trans('designer.panelDock.closeTitle')"
          @click="panel.closePopout"
        >
          <icon name="close" class="h-3.5 w-3.5" />
        </button>
      </header>
      <template v-for="definition in panels" :key="definition.id">
        <div
          v-show="activeId === definition.id"
          :id="`panel-content-${group.id}-${definition.id}`"
          class="panel-group__content"
          role="tabpanel"
          :aria-labelledby="`panel-tab-${group.id}-${definition.id}`"
        >
          <error-boundary :runtime="ctx.errors">
            <component :is="definition.component" />
            <template #fallback="{ error, reset }">
              <fallback-block
                :detail="describeError(error)"
                :title="trans('designer.designerShell.panelRenderFailed')"
                @retry="reset"
              />
            </template>
          </error-boundary>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.panel-group {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.panel-group--collapsed {
  flex: none;
  overflow: visible;
  border-bottom: 1px solid var(--color-edge);
  padding: 4px 0;
}
.panel-group__rail {
  display: flex;
  flex-direction: column;
}
.panel-group__rail-tab {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  flex-shrink: 0;
  padding: 0 8px;
  border-left: 2px solid transparent;
  cursor: pointer;
  text-align: left;
}
.panel-group__rail-tab:hover {
  background: var(--color-panel-3);
}
.panel-group__rail-tab--active {
  background: var(--color-panel-3);
  border-left-color: var(--color-accent);
}
.panel-group__label {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.panel-group__surface {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--color-panel);
}
.panel-group__surface--popout {
  position: fixed;
  z-index: calc(var(--z-index-panel-float) + 2);
  border: 1px solid var(--color-edge-2);
  box-shadow: 0 8px 24px var(--color-shadow);
}
.panel-group__header {
  display: flex;
  align-items: center;
  height: 30px;
  flex-shrink: 0;
  background: var(--color-panel-2);
  border-bottom: 1px solid var(--color-edge);
  cursor: move;
}
.panel-group__tabs {
  display: flex;
  min-width: 0;
  max-width: calc(100% - 30px);
  overflow-x: auto;
  scrollbar-width: thin;
  align-self: stretch;
}
.panel-group__tab {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 0 10px;
  border-right: 1px solid var(--color-edge);
  border-top: 2px solid transparent;
  color: var(--color-ink-dim);
  cursor: grab;
  font-size: 11px;
}
.panel-group__tab--active {
  color: var(--color-ink);
  background: var(--color-panel);
  border-top-color: var(--color-accent);
}
.panel-group__grip {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex: 1;
  min-width: 16px;
  padding-right: 4px;
  height: 100%;
  color: var(--color-ink-dim);
}
.panel-group__button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  cursor: pointer;
}
.panel-group__button:hover {
  background: var(--color-panel-3);
}
.panel-group__content {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
</style>
