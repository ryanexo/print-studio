<template>
  <template v-if="pageSelection.length === 1 && pageSelection[0]">
    <div
      class="pointer-events-none absolute z-[997]"
      :style="boxStyle(pageSelection[0])"
    >
      <div class="absolute inset-0 border border-accent"></div>
      <!-- 抓手工具下手柄让位给画布平移，仅保留选中框 -->
      <template v-if="!pageSelection[0].locked && store.activeTool !== 'hand'">
        <div
          v-for="handleId in HANDLES"
          :key="handleId"
          class="pointer-events-auto absolute h-2 w-2 border border-accent bg-white"
          :style="handleStyle(handleId)"
          @pointerdown.stop.prevent="onResizeDown($event, handleId)"
        ></div>
        <div
          class="pointer-events-auto absolute left-1/2 h-[1px] w-[1px]"
          :style="{ top: 0, marginLeft: '-0.5px' }"
        >
          <div
            class="absolute h-4 w-4 -translate-x-1/2 -translate-y-6 cursor-grab rounded-full border border-accent bg-white hover:bg-accent/20"
            :style="{ left: 0, top: 0 }"
            title="拖拽旋转（按住 Shift 吸附 15°）"
            @pointerdown.stop.prevent="onRotateDown"
          ></div>
        </div>
      </template>
    </div>
  </template>

  <template v-else-if="pageSelection.length > 1">
    <!-- 成员细边框 -->
    <div
      v-for="node in pageSelection"
      :key="node.id"
      class="pointer-events-none absolute z-[996] border border-accent/50"
      :style="boxStyle(node)"
    ></div>
    <!-- 整体包围盒 + 角手柄（多选不支持旋转） -->
    <div class="pointer-events-none absolute z-[997]" :style="multiBoxStyle">
      <div class="absolute inset-0 border border-dashed border-accent"></div>
      <div
        v-for="handleId in handActive ? [] : CORNER_HANDLES"
        :key="handleId"
        class="pointer-events-auto absolute h-2 w-2 border border-accent bg-white"
        :style="handleStyle(handleId)"
        @pointerdown.stop.prevent="onResizeDown($event, handleId)"
      ></div>
    </div>
  </template>
</template>

<script setup lang="ts">
import type { ElementNode, PageNode } from '@/core/types'
import { HANDLE_IDS, rotatedAabb, unionRects, type HandleId } from '@/core/geometry'
import { beginResizeDrag, beginRotateDrag } from '@/designer/interactions/transform'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed } from 'vue'

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorStore()
const HANDLES = HANDLE_IDS
const CORNER_HANDLES: HandleId[] = ['nw', 'ne', 'se', 'sw']

/** 抓手工具下隐藏操作手柄，把按下事件让给画布平移 */
const handActive = computed(() => store.activeTool === 'hand')

const pageSelection = computed<ElementNode[]>(() => {
  return store.selectedNodes.filter(node => node.visible)
})

const multiBounds = computed(() => {
  if (pageSelection.value.length < 2) {
    return null
  }
  return unionRects(pageSelection.value.map(node => nodeAabb(node)))
})

const multiBoxStyle = computed(() => {
  const bounds = multiBounds.value
  if (!bounds) {
    return {}
  }
  return {
    left: `${bounds.x * props.pxPerMm}px`,
    top: `${bounds.y * props.pxPerMm}px`,
    width: `${bounds.width * props.pxPerMm}px`,
    height: `${bounds.height * props.pxPerMm}px`,
  }
})

function nodeAabb(node: ElementNode) {
  return rotatedAabb({ x: node.x, y: node.y, width: node.width, height: node.height }, node.rotation)
}

function boxStyle(node: ElementNode): Record<string, string> {
  const style: Record<string, string> = {
    left: `${node.x * props.pxPerMm}px`,
    top: `${node.y * props.pxPerMm}px`,
    width: `${node.width * props.pxPerMm}px`,
    height: `${node.height * props.pxPerMm}px`,
  }
  if (node.rotation) {
    style.transform = `rotate(${node.rotation}deg)`
  }
  return style
}

const HANDLE_POSITIONS: Record<HandleId, { left: string, top: string, cursor: string }> = {
  nw: { left: '0%', top: '0%', cursor: 'nwse-resize' },
  n: { left: '50%', top: '0%', cursor: 'ns-resize' },
  ne: { left: '100%', top: '0%', cursor: 'nesw-resize' },
  e: { left: '100%', top: '50%', cursor: 'ew-resize' },
  se: { left: '100%', top: '100%', cursor: 'nwse-resize' },
  s: { left: '50%', top: '100%', cursor: 'ns-resize' },
  sw: { left: '0%', top: '100%', cursor: 'nesw-resize' },
  w: { left: '0%', top: '50%', cursor: 'ew-resize' },
}

function handleStyle(handleId: HandleId): Record<string, string> {
  const position = HANDLE_POSITIONS[handleId]
  return {
    left: position.left,
    top: position.top,
    transform: 'translate(-50%, -50%)',
    cursor: position.cursor,
  }
}

function onResizeDown(event: PointerEvent, handleId: HandleId): void {
  beginResizeDrag(event, handleId, props.page)
}

function onRotateDown(event: PointerEvent): void {
  const node = pageSelection.value[0]
  if (node) {
    beginRotateDrag(event, node.id, props.page)
  }
}
</script>
