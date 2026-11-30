<script setup lang="ts">
import { useWindowSize } from '@vueuse/core'
import { computed, ref } from 'vue'

import type { PanelColumn, PanelGroup } from '../../stores/types'
import type { PanelInteractions } from './use-panel-interactions'

import { ErrorBoundary } from '../../../components/error-fallback'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { describeError } from '../../../core/errors'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import FallbackBlock from '../ui/fallback-block.vue'
import Icon from '../ui/icon.vue'
import InspectorButton from './inspector-button.vue'

defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()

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
const sectionCollapsed = computed(
  () => !props.collapsed && props.group.collapsed === true,
)
const sectionTitle = computed(() =>
  panels.value
    .find((definition) => definition.id === activeId.value)
    ?.sectionTitle?.(),
)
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
        event.target instanceof HTMLElement &&
        Boolean(event.target.dataset.dockTab)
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
  const buttons = root.value?.querySelectorAll<HTMLButtonElement>(
    '[role="tab"][data-dock-tab]',
  )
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

function activateSection(panelId: string): void {
  if (!props.collapsed && panels.value.length === 1) {
    panel.toggleGroup(props.column.id, props.group.id)
    return
  }
  panel.activate(props.group.id, panelId)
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
    v-bind="$attrs"
    ref="root"
    data-component="panel-group"
    :data-collapsed="collapsed"
    class="flex flex-col min-w-0 overflow-hidden"
    :class="[
      bem('panel-group'),
      collapsed
        ? [bem('panel-group--collapsed')]
        : 'min-h-9 rounded-md border border-edge',
    ]"
    :data-dock-group="group.id"
  >
    <div
      v-if="collapsed"
      class="flex flex-col"
      :class="bem('panel-group__rail')"
      role="tablist"
      aria-orientation="vertical"
    >
      <button
        v-for="definition in panels"
        :key="definition.id"
        data-component="panel-group__rail-tab"
        :data-active="isOpen && activeId === definition.id"
        class="flex items-center gap-2 shrink-0 cursor-pointer text-left text-ink-dim h-8.5 [padding:0_8px] border border-transparent hover:bg-panel-3 hover:text-navigation-hover-ink"
        :class="[
          bem('panel-group__rail-tab'),
          {
            [bem('panel-group__rail-tab--active')]:
              isOpen && activeId === definition.id,
          },
        ]"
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
        <span
          v-if="!iconsOnly"
          data-test-part="panel-group__label"
          class="overflow-hidden whitespace-nowrap text-ellipsis"
          :class="bem('panel-group__label')"
        >
          {{ definition.title() }}
        </span>
      </button>
    </div>
    <div
      v-if="!collapsed || isOpen"
      data-component="panel-group__surface"
      class="flex flex-1 flex-col min-w-0 min-h-0 overflow-hidden bg-panel"
      :class="[
        bem('panel-group__surface'),
        { [bem('panel-group__surface--popout')]: collapsed },
      ]"
      :style="collapsed ? popoutStyle : undefined"
      data-panel-surface
      :data-panel-popout="collapsed"
    >
      <header
        data-test-part="panel-group__header"
        class="flex items-center h-8.5 shrink-0 bg-panel-2 border-b border-edge cursor-move"
        :class="bem('panel-group__header')"
        data-panel-header
        @pointerdown.self="startGroupDrag"
      >
        <div
          data-component="panel-group__tabs"
          class="flex min-w-0 overflow-x-auto [align-self:stretch]"
          :class="[
            bem('panel-group__tabs'),
            !collapsed && panels.length === 1 ? 'flex-1' : 'gap-0.5 p-0.5',
          ]"
          :role="collapsed || panels.length > 1 ? 'tablist' : undefined"
        >
          <button
            v-for="definition in panels"
            :id="`panel-tab-${group.id}-${definition.id}`"
            :key="definition.id"
            data-component="panel-group__tab"
            :data-active="activeId === definition.id"
            type="button"
            :role="collapsed || panels.length > 1 ? 'tab' : undefined"
            class="flex items-center gap-1.5 shrink-0 cursor-pointer px-2 text-xs text-ink-dim hover:bg-panel-3 hover:text-navigation-hover-ink"
            :aria-expanded="
              collapsed || panels.length > 1 ? undefined : !sectionCollapsed
            "
            :class="[
              bem('panel-group__tab'),
              {
                [bem('panel-group__tab--active')]: activeId === definition.id,
                'flex-1': !collapsed && panels.length === 1,
                'rounded border border-transparent':
                  collapsed || panels.length > 1,
              },
            ]"
            :data-dock-tab="definition.id"
            :title="
              !collapsed && panels.length === 1
                ? (sectionTitle ?? definition.title())
                : definition.title()
            "
            :aria-selected="
              collapsed || panels.length > 1
                ? activeId === definition.id
                : undefined
            "
            :aria-controls="`panel-content-${group.id}-${definition.id}`"
            :tabindex="activeId === definition.id ? 0 : -1"
            @pointerdown.stop="startTabDrag($event, definition.id)"
            @click="activateSection(definition.id)"
          >
            <icon
              v-if="!collapsed && panels.length === 1"
              name="chevron-down"
              class="size-3 shrink-0 text-ink-dim"
              :class="{ '-rotate-90': sectionCollapsed }"
            />
            <icon
              :name="definition.icon"
              class="size-4 shrink-0 text-ink-dim"
            />
            {{
              !collapsed && panels.length === 1
                ? (sectionTitle ?? definition.title())
                : definition.title()
            }}
          </button>
        </div>
        <div
          data-test-part="panel-group__grip"
          class="flex items-center justify-end min-w-6 pr-1.5 h-full text-ink-dim"
          :class="[
            bem('panel-group__grip'),
            { 'flex-1': collapsed || panels.length > 1 },
          ]"
          :title="trans('designer.panelDock.moveGroupTitle')"
          @pointerdown="startGroupDrag"
        >
          <icon name="drag" class="h-3 w-3" />
        </div>
        <inspector-button
          v-if="!collapsed && panels.length > 1"
          :icon="sectionCollapsed ? 'chevron-right' : 'chevron-down'"
          :label="
            trans(
              sectionCollapsed
                ? 'designer.panelFrame.expandTitle'
                : 'designer.panelFrame.collapseTitle',
            )
          "
          :aria-expanded="!sectionCollapsed"
          @click="panel.toggleGroup(column.id, group.id)"
        />
        <inspector-button
          v-if="column.floating"
          icon="panel-dock"
          :label="trans('designer.panelFrame.dockTitle')"
          @click="dockGroup"
        />
        <inspector-button
          v-if="collapsed"
          icon="close"
          :label="trans('designer.panelDock.closeTitle')"
          @click="panel.closePopout"
        />
      </header>
      <template v-for="definition in panels" :key="definition.id">
        <div
          v-show="!sectionCollapsed && activeId === definition.id"
          :id="`panel-content-${group.id}-${definition.id}`"
          class="flex flex-1 min-h-0 min-w-0 overflow-hidden"
          :class="bem('panel-group__content')"
          :role="collapsed || panels.length > 1 ? 'tabpanel' : 'region'"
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
[data-component='panel-group__tab']:focus-visible,
[data-component='panel-group__rail-tab']:focus-visible {
  outline: 1px solid var(--color-focus-border);
  outline-offset: -2px;
}

[data-component='panel-group'][data-collapsed='true'] {
  flex: none;
  overflow: visible;
  border-bottom: 1px solid var(--color-edge);
  padding: 4px 0;
}

:global(:root[theme-mode='light'] [data-component='panel-group']) {
  border-radius: 0;
}

:global(:root[theme-mode='light'] [data-component='panel-group__tab']) {
  border-radius: 0;
}

[data-component='panel-group__rail-tab'][data-active='true'] {
  background: var(--color-tab-selected);
  border-color: var(--color-tab-selected-border);
  color: var(--color-on-tab-selected);
}

[data-component='panel-group__surface'][data-panel-popout='true'] {
  position: fixed;
  z-index: calc(var(--z-index-panel-float) + 2);
  border: 1px solid var(--color-edge-2);
  box-shadow: 0 8px 24px var(--color-shadow);
}
[data-component='panel-group__tabs'] {
  scrollbar-width: thin;
}

[data-component='panel-group__tab'][role='tab'][data-active='true'] {
  border-color: var(--color-tab-selected-border);
  background: var(--color-tab-selected);
  color: var(--color-on-tab-selected);
}

[data-component='panel-group__rail-tab'][data-active='true']:hover,
[data-component='panel-group__tab'][role='tab'][data-active='true']:hover {
  background: var(--color-tab-selected-hover);
}

[data-component='panel-group__rail-tab'][data-active='true']:active,
[data-component='panel-group__tab'][role='tab'][data-active='true']:active {
  background: var(--color-tab-selected-pressed);
}

[data-component='panel-group__tab'][role='tab'][data-active='true'] :deep(svg),
[data-component='panel-group__tab'][role='tab']:hover :deep(svg) {
  color: inherit;
}

[data-component='panel-group__tab'][data-active='true'] {
  color: var(--color-ink);
  font-weight: 600;
}
</style>
