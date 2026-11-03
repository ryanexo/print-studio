<template>
  <div v-if="store.settings.showGuides" class="pointer-events-none absolute inset-0 z-[850] overflow-hidden">
    <div
      v-for="guide in page.guides"
      :key="guide.id"
      class="pointer-events-auto absolute"
      :class="store.settings.guidesLocked ? 'cursor-default' : (guide.orientation === 'horizontal' ? 'cursor-ns-resize' : 'cursor-ew-resize')"
      :style="guideStyle(guide)"
      :title="store.settings.guidesLocked ? '参考线已锁定（视图 → 锁定参考线）' : '拖动移动参考线 · 双击精确位置 · 拖出页面删除'"
      @pointerdown="onGuidePointerDown($event, guide)"
      @dblclick="onGuideDblClick(guide)"
    >
      <div class="absolute bg-cyan-400/80" :style="lineStyle(guide)"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Guide, PageNode } from '@/core/types'
import { beginGuideDrag } from '@/designer/interactions/guides'
import { useEditorStore } from '@/designer/stores/editor-store'

const props = defineProps<{
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorStore()

/** 抓手工具下参考线不拦截按下事件，让事件冒泡到舞台执行平移；锁定时不允许拖动 */
function onGuidePointerDown(event: PointerEvent, guide: Guide): void {
  if (store.activeTool === 'hand' || store.settings.guidesLocked) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  beginGuideDrag(event, props.page, guide)
}

/** 双击参考线 → 打开精确位置对话框（同 PS 双击精确移动） */
function onGuideDblClick(guide: Guide): void {
  store.openDialog('guide', props.page.id, undefined, guide.id)
}

function guideStyle(guide: Guide): Record<string, string> {
  if (guide.orientation === 'horizontal') {
    return {
      left: '0',
      right: '0',
      top: `${guide.position * props.pxPerMm - 3}px`,
      height: '7px',
    }
  }
  return {
    top: '0',
    bottom: '0',
    left: `${guide.position * props.pxPerMm - 3}px`,
    width: '7px',
  }
}

function lineStyle(guide: Guide): Record<string, string> {
  if (guide.orientation === 'horizontal') {
    return {
      left: '0',
      right: '0',
      top: '3px',
      height: '1px',
    }
  }
  return {
    top: '0',
    bottom: '0',
    left: '3px',
    width: '1px',
  }
}
</script>
