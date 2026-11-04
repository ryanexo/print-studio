<template>
  <template v-for="group in pageGroups" :key="group.id">
    <!-- 区块包围盒（虚线框，不拦截元素交互） -->
    <div
      class="pointer-events-none absolute z-[800] rounded-sm border border-dashed"
      :class="
        isSelected(group) ? 'border-accent bg-accent/5' : 'border-accent/40'
      "
      :style="boundsStyle(group)"
    ></div>
    <!-- 角标：显示名称与绑定集合，点击选中区块成员 -->
    <button
      type="button"
      class="absolute z-[801] flex h-[18px] items-center gap-1 rounded-sm px-1.5 text-[10px] shadow-sm"
      :class="
        isSelected(group)
          ? 'bg-accent text-white'
          : 'bg-accent/85 text-white hover:bg-accent'
      "
      :style="badgeStyle(group)"
      title="循环区块（点击选中成员）"
      @click.stop="selectGroup(group)"
    >
      <icon name="loop" class="h-3 w-3" />
      <span class="max-w-[160px] truncate">{{ group.name }}</span>
      <span class="max-w-[120px] truncate opacity-80">
        {{ group.collection || '未绑定数组' }}
      </span>
    </button>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { PageNode, RepeatGroup } from '@/core/types'

import { unionRects } from '@/core/geometry'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorStore()

const pageGroups = computed<RepeatGroup[]>(() => {
  return (store.document.repeatGroups ?? []).filter(
    (group) => group.pageId === props.page.id,
  )
})

function memberBounds(group: RepeatGroup) {
  const members = props.page.elements.filter((node) =>
    group.elementIds.includes(node.id),
  )
  return unionRects(
    members.map((node) => ({
      height: node.height,
      width: node.width,
      x: node.x,
      y: node.y,
    })),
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
  return store.selectionGroup?.id === group.id
}

function selectGroup(group: RepeatGroup): void {
  store.selectIds([...group.elementIds])
}
</script>
