<script setup lang="ts">
import type { Rect } from '../../../core/geometry'
import type { PageNode, RepeatGroup } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { layerGroupKey } from '../../../core/layer-groups'
import { getLayoutBounds } from '../../../core/layout-bounds'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { beginMoveDrag } from '../../interactions/move'
import Icon from '../ui/icon.vue'
import { blockBadgeClass, blockBadgeStyle } from './block-badge-style'

const bem = useClassPrefix()

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const ctx = useEditorContext()
const store = ctx.store()

const pageGroups = useElementRegistryQuery((elements) => {
  return store.repeatGroup
    .getByPage(props.page.id)
    .filter(
      (group) =>
        group.visible !== false &&
        (!store.elementGroup.isolatedIds ||
          group.elementIds.some((id) =>
            store.elementGroup.isolatedIds?.has(id),
          )),
    )
    .map((group) => {
      return {
        bounds: getLayoutBounds(
          store.repeatGroup.getMembers(group.id),
          elements,
        ),
        collection:
          group.collection || trans('designer.repeatOverlay.unboundCollection'),
        group,
      }
    })
})

function boundsStyle(bounds: null | Rect): Record<string, string> {
  if (!bounds) {
    return { display: 'none' }
  }
  return {
    height: `${bounds.height * props.pxPerMm}px`,
    left: `${bounds.x * props.pxPerMm}px`,
    top: `${bounds.y * props.pxPerMm}px`,
    width: `${bounds.width * props.pxPerMm}px`,
  }
}

function badgeStyle(bounds: null | Rect): Record<string, string> {
  if (!bounds) {
    return { display: 'none' }
  }
  return blockBadgeStyle(bounds, props.pxPerMm)
}

function isSelected(group: RepeatGroup): boolean {
  return store.repeatGroup.selected?.id === group.id
}

function selectGroup(group: RepeatGroup): void {
  store.selection.setTargets([layerGroupKey('repeatGroup', group.id)])
}

function moveGroup(event: PointerEvent, group: RepeatGroup): void {
  if (event.button !== 0 || store.view.activeTool !== 'select') {
    return
  }
  if (store.repeatGroup.getMembers(group.id).some(store.selection.isLocked)) {
    return
  }
  store.scope.activate(props.page.id)
  store.selection.setTargets([layerGroupKey('repeatGroup', group.id)])
  const firstId = group.elementIds[0]
  if (firstId) {
    beginMoveDrag(store, event, firstId, props.page, { selectOnClick: false })
  }
}
</script>

<template>
  <template v-for="{ bounds, collection, group } in pageGroups" :key="group.id">
    <!-- 区块包围盒（虚线框，不拦截元素交互） -->
    <div
      class="pointer-events-none absolute z-canvas-repeat rounded-sm border border-dashed"
      :class="
        isSelected(group) ? 'border-accent bg-accent/5' : 'border-accent/40'
      "
      :style="boundsStyle(bounds)"
    ></div>
    <!-- 角标：显示名称与绑定集合，点击选中区块成员 -->
    <button
      data-component="repeat-overlay__label"
      :data-selected="isSelected(group)"
      type="button"
      class="shadow-sm"
      :class="[
        blockBadgeClass,
        bem('repeat-overlay__label'),
        isSelected(group)
          ? 'repeat-overlay__label--selected bg-accent text-on-accent'
          : 'bg-accent/85 text-on-accent hover:bg-accent',
      ]"
      :style="badgeStyle(bounds)"
      :title="
        trans('designer.repeatOverlay.moveMembersTitle', {
          name: group.name,
          collection,
        })
      "
      @pointerdown.stop="moveGroup($event, group)"
      @click.stop="selectGroup(group)"
    >
      <icon name="loop" class="shrink-0 text-xs" />
      <span class="max-w-40 truncate">{{ group.name }}</span>
      <span
        data-component="repeat-overlay__collection"
        class="max-w-30 truncate opacity-80"
        :class="bem('repeat-overlay__collection')"
      >
        {{ collection }}
      </span>
    </button>
  </template>
</template>

<style>
:root:not([theme-mode='light']) [data-component='repeat-overlay__label'] {
  background-color: var(--color-accent-solid);
}

:root:not([theme-mode='light'])
  [data-component='repeat-overlay__label']:is(:hover, :focus-visible) {
  background-color: var(--color-accent-solid-hover);
}

:root:not([theme-mode='light'])
  [data-component='repeat-overlay__label']:is(
    [data-component='repeat-overlay__label'][data-selected='true'],
    :active
  ) {
  background-color: var(--color-accent-solid-active);
}

:root:not([theme-mode='light']) [data-component='repeat-overlay__collection'] {
  opacity: 1;
}
</style>
