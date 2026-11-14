<script setup lang="ts">
import { computed } from 'vue'

import type { PageNode, RepeatGroup } from '@/core/types'

import { unionRects } from '@/core/geometry'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginMoveDrag } from '@/designer/interactions/move'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorContext().store()

const pageGroups = computed<RepeatGroup[]>(() => {
  return store.repeatGroup.getByPage(props.page.id)
})

function memberBounds(group: RepeatGroup) {
  const members = store.repeatGroup.getMembers(group.id)
  return unionRects(
    members.map((node) => {
      return {
        height: node.height,
        width: node.width,
        x: node.x,
        y: node.y,
      }
    }),
  )
}

function boundsStyle(group: RepeatGroup): Record<string, string> {
  const bounds = memberBounds(group)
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

function badgeStyle(group: RepeatGroup): Record<string, string> {
  const bounds = memberBounds(group)
  if (!bounds) {
    return { display: 'none' }
  }
  return {
    left: `${bounds.x * props.pxPerMm}px`,
    top: `${(bounds.y - 20 / props.pxPerMm) * props.pxPerMm}px`,
  }
}

function isSelected(group: RepeatGroup): boolean {
  return store.repeatGroup.selected?.id === group.id
}

function selectGroup(group: RepeatGroup): void {
  store.selection.set([...group.elementIds])
}

function moveGroup(event: PointerEvent, group: RepeatGroup): void {
  if (event.button !== 0 || store.view.activeTool !== 'select') {
    return
  }
  if (store.repeatGroup.getMembers(group.id).some((node) => node.locked)) {
    return
  }
  store.scope.activate(props.page.id)
  store.selection.set([...group.elementIds])
  const firstId = group.elementIds[0]
  if (firstId) {
    beginMoveDrag(store, event, firstId, props.page, { selectKeyObject: false })
  }
}
</script>

<template>
  <template v-for="group in pageGroups" :key="group.id">
    <!-- 区块包围盒（虚线框，不拦截元素交互） -->
    <div
      class="pointer-events-none absolute z-canvas-repeat rounded-sm border border-dashed"
      :class="
        isSelected(group) ? 'border-accent bg-accent/5' : 'border-accent/40'
      "
      :style="boundsStyle(group)"
    ></div>
    <!-- 角标：显示名称与绑定集合，点击选中区块成员 -->
    <button
      type="button"
      class="absolute z-canvas-repeat-label flex h-[18px] cursor-move items-center gap-1 rounded-sm px-1.5 text-[10px] shadow-sm"
      :class="
        isSelected(group)
          ? 'bg-accent text-white'
          : 'bg-accent/85 text-white hover:bg-accent'
      "
      :style="badgeStyle(group)"
      :title="trans('designer.repeatOverlay.moveMembersTitle')"
      @pointerdown.stop="moveGroup($event, group)"
      @click.stop="selectGroup(group)"
    >
      <icon name="loop" class="h-3 w-3" />
      <span class="max-w-[160px] truncate">{{ group.name }}</span>
      <span class="max-w-[120px] truncate opacity-80">
        {{
          group.collection || trans('designer.repeatOverlay.unboundCollection')
        }}
      </span>
    </button>
  </template>
</template>
