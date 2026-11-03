<template>
  <div class="relative flex-1 overflow-hidden bg-canvas">
    <ruler
      v-if="store.settings.showRulers"
      orientation="horizontal"
      class="absolute inset-x-0 top-0 z-20"
    />
    <ruler
      v-if="store.settings.showRulers"
      orientation="vertical"
      class="absolute inset-y-0 left-0 z-20"
    />

    <div
      ref="scrollEl"
      class="absolute inset-0 overflow-auto"
      :class="[panningClass, rulerPaddingClass]"
      @scroll="onScroll"
      @wheel="onWheel"
      @pointerdown="onStagePointerDown"
      @pointermove="onStagePointerMove"
      @pointerleave="store.cursorContent = null"
    >
      <div ref="contentEl" class="relative" :style="contentStyle">
        <page-view
          v-for="layout in store.pageLayouts"
          :key="layout.page.id"
          :page="layout.page"
          :offset-x="layout.x"
          :offset-y="layout.y"
          :px-per-mm="store.pxPerMm"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PageNode } from '@/core/types'
import { clamp } from '@/core/units'
import { PX_PER_MM } from '@/core/units'
import { STAGE_PADDING_MM } from '@/designer/stores/editor-store'
import { contentMmFromClient, registerStageController, registerStageElements } from '@/designer/services/stage-service'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import PageView from './page-view.vue'
import Ruler from './ruler.vue'

const RULER_THICKNESS = 20

const store = useEditorStore()
const scrollEl = ref<HTMLElement | null>(null)
const contentEl = ref<HTMLElement | null>(null)
const panning = ref(false)

const contentStyle = computed(() => ({
  width: `${store.contentSizeMm.width * store.pxPerMm}px`,
  height: `${store.contentSizeMm.height * store.pxPerMm}px`,
}))

const rulerPaddingClass = computed(() => {
  return store.settings.showRulers ? 'pt-[20px] pl-[20px]' : ''
})

const panningClass = computed(() => {
  if (panning.value) {
    return 'cursor-grabbing select-none'
  }
  if (store.spacePanning || store.activeTool === 'hand') {
    return 'cursor-grab'
  }
  return ''
})

function onScroll(): void {
  const el = scrollEl.value
  if (!el) {
    return
  }
  store.scrollPos = { left: el.scrollLeft, top: el.scrollTop }
}

function onWheel(event: WheelEvent): void {
  if (!(event.ctrlKey || event.metaKey)) {
    return
  }
  event.preventDefault()
  const el = scrollEl.value
  if (!el) {
    return
  }
  const rect = el.getBoundingClientRect()
  const viewportX = event.clientX - rect.left
  const viewportY = event.clientY - rect.top
  // 光标锚定缩放：先算出光标下的内容点，缩放后把同一点滚回光标处
  const contentX = (el.scrollLeft + viewportX) / (PX_PER_MM * store.zoom)
  const contentY = (el.scrollTop + viewportY) / (PX_PER_MM * store.zoom)
  const factor = Math.exp(-event.deltaY * 0.0018)
  const newZoom = clamp(store.zoom * factor, 0.05, 8)
  store.setZoom(newZoom)
  void nextTick(() => {
    el.scrollLeft = contentX * PX_PER_MM * newZoom - viewportX
    el.scrollTop = contentY * PX_PER_MM * newZoom - viewportY
  })
}

/** 空格 / 抓手工具 / 中键拖拽平移（capture 语义：优先于元素交互） */
function onStagePointerDown(event: PointerEvent): void {
  const isPanGesture = store.spacePanning || store.activeTool === 'hand' || event.button === 1
  if (!isPanGesture) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  const el = scrollEl.value
  if (!el) {
    return
  }
  panning.value = true
  const startClientX = event.clientX
  const startClientY = event.clientY
  const startLeft = el.scrollLeft
  const startTop = el.scrollTop

  const onMove = (moveEvent: PointerEvent) => {
    el.scrollLeft = startLeft - (moveEvent.clientX - startClientX)
    el.scrollTop = startTop - (moveEvent.clientY - startClientY)
  }
  const onUp = () => {
    panning.value = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

function onStagePointerMove(event: PointerEvent): void {
  store.cursorContent = contentMmFromClient(event.clientX, event.clientY, store.zoom)
}

function fitToViewport(): void {
  const el = scrollEl.value
  if (!el) {
    return
  }
  const bounds = store.pagesBoundsMm
  if (!bounds) {
    return
  }
  // 以“页面并集 + 四周 FIT 边距”为准（画布留白巨大，不能按整个画布适应）
  const fitWidth = (bounds.width + STAGE_PADDING_MM * 2) * PX_PER_MM
  const fitHeight = (bounds.height + STAGE_PADDING_MM * 2) * PX_PER_MM
  const viewportWidth = el.clientWidth - (store.settings.showRulers ? RULER_THICKNESS : 0)
  const viewportHeight = el.clientHeight - (store.settings.showRulers ? RULER_THICKNESS : 0)
  const scale = Math.min(viewportWidth / fitWidth, viewportHeight / fitHeight)
  store.setZoom(clamp(scale, 0.05, 4))
  // 缩放生效后把页面中心滚动到视口中心
  void nextTick(() => {
    const pad = store.settings.showRulers ? RULER_THICKNESS : 0
    const px = store.pxPerMm
    el.scrollLeft = (bounds.x + bounds.width / 2) * px + pad - el.clientWidth / 2
    el.scrollTop = (bounds.y + bounds.height / 2) * px + pad - el.clientHeight / 2
  })
}

function zoomReset(): void {
  store.setZoom(1)
}

onMounted(() => {
  registerStageElements(scrollEl.value, contentEl.value)
  registerStageController({ fitToViewport, zoomReset, scrollToPage })
  const el = scrollEl.value
  if (el) {
    store.viewportSize = { width: el.clientWidth, height: el.clientHeight }
  }
})

onBeforeUnmount(() => {
  registerStageElements(null, null)
  registerStageController(null)
})

/** 舞台能力经 stage-service 控制器插槽暴露给命令层 / 扩展（见 stage-service.ts） */
function scrollToPage(page: PageNode): void {
  const layout = store.pageLayouts.find(item => item.page.id === page.id)
  const el = scrollEl.value
  if (!layout || !el) {
    return
  }
  el.scrollTo({
    left: (layout.x - 10) * store.pxPerMm,
    top: (layout.y - 10) * store.pxPerMm,
    behavior: 'smooth',
  })
}
</script>
