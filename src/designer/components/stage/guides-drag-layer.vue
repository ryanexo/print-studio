<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'

const store = useEditorContext().store()

/** 只查询当前参考线和页面布局，文档数据仍由对应 store 管理。 */
const dragGuide = computed(() => {
  const dragging = store.view.draggingGuide
  if (!dragging || !store.view.settings.showGuides) {
    return null
  }

  const layout = store.view.getLayout(dragging.pageId)
  const guide = store.guide.get(dragging.pageId, dragging.guideId)
  if (!guide || !layout) {
    return null
  }

  return { guide, layout }
})

const lineStyle = computed(() => {
  const drag = dragGuide.value
  if (!drag) {
    return {}
  }

  if (drag.guide.orientation === 'horizontal') {
    return {
      height: '1px',
      left: '0',
      right: '0',
      top: `${(drag.layout.y + drag.guide.position) * store.view.pxPerMm}px`,
    }
  }

  return {
    bottom: '0',
    left: `${(drag.layout.x + drag.guide.position) * store.view.pxPerMm}px`,
    top: '0',
    width: '1px',
  }
})
</script>

<template>
  <div
    v-if="dragGuide"
    class="pointer-events-none absolute inset-0 z-canvas-guide overflow-hidden"
  >
    <div class="absolute bg-cyan-400/80" :style="lineStyle"></div>
  </div>
</template>
