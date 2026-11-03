<template>
  <div
    class="absolute"
    :style="{
      left: `${offsetX * pxPerMm}px`,
      top: `${offsetY * pxPerMm}px`,
      width: `${page.width * pxPerMm}px`,
      height: `${page.height * pxPerMm}px`,
    }"
  >
    <div
      class="absolute left-0 right-0 flex items-center justify-between px-0.5 text-[10px] text-ink-dim"
      :style="{ top: `-16px` }"
    >
      <span
        class="cursor-default"
        :class="{ 'text-accent': store.activePageId === page.id }"
        @dblclick.stop="store.openDialog('page', page.id)"
      >
        {{ page.name }} · {{ round(page.width) }} × {{ round(page.height) }} mm
      </span>
      <span class="opacity-0 transition-opacity group-hover/page:opacity-100"></span>
    </div>

    <div
      class="page-surface absolute inset-0 overflow-hidden shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      :class="{ 'outline outline-1 outline-accent': store.activePageId === page.id }"
      :style="{ background: page.background || '#ffffff' }"
      @pointerdown="onSurfacePointerDown"
      @contextmenu.prevent="onSurfaceContextMenu"
      @dragover.prevent
      @drop="onImageDrop"
    >
      <div
        v-if="store.settings.showGrid"
        class="pointer-events-none absolute inset-0"
        :style="gridStyle"
      ></div>

      <element-renderer
        v-for="(node, index) in displayElements"
        :key="node.id"
        :node="node"
        :index="index"
        :page="page"
        :px-per-mm="pxPerMm"
      />

      <element-renderer
        v-if="draftHere"
        :node="draftHere"
        :index="-1"
        :page="page"
        :px-per-mm="pxPerMm"
        is-draft
      />

      <guides-layer :page="page" :px-per-mm="pxPerMm" />

      <repeat-overlay :page="page" :px-per-mm="pxPerMm" />

      <template v-if="snapLinesHere">
        <div
          v-for="(x, index) in snapLinesHere.v"
          :key="`v-${index}`"
          class="pointer-events-none absolute z-[999]"
          :style="{ left: `${x * pxPerMm}px`, top: 0, bottom: 0, width: '1px', background: '#f472b6' }"
        ></div>
        <div
          v-for="(y, index) in snapLinesHere.h"
          :key="`h-${index}`"
          class="pointer-events-none absolute z-[999]"
          :style="{ top: `${y * pxPerMm}px`, left: 0, right: 0, height: '1px', background: '#f472b6' }"
        ></div>
      </template>

      <div
        v-if="marqueeHere"
        class="pointer-events-none absolute z-[998] border border-accent bg-accent/10"
        :style="{
          left: `${marqueeHere.rect.x * pxPerMm}px`,
          top: `${marqueeHere.rect.y * pxPerMm}px`,
          width: `${marqueeHere.rect.width * pxPerMm}px`,
          height: `${marqueeHere.rect.height * pxPerMm}px`,
        }"
      ></div>

      <selection-overlay :page="page" :px-per-mm="pxPerMm" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ElementNode, PageNode } from '@/core/types'
import type { Point, Rect } from '@/core/geometry'
import { rectContainsPoint, rotatedAabb, unionRects } from '@/core/geometry'
import { beginCreateDrag } from '@/designer/interactions/create'
import { beginMarqueeDrag } from '@/designer/interactions/marquee'
import { beginMoveDrag } from '@/designer/interactions/move'
import { elementRegistry } from '@/core/element-registry'
import { createDataContext, createChildContext, resolveElementNode, resolvePath, WarningCollector } from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import { imageToDataUrl } from '@/core/render/image'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed } from 'vue'
import ElementRenderer from './element-renderer.vue'
import GuidesLayer from './guides-layer.vue'
import RepeatOverlay from './repeat-overlay.vue'
import SelectionOverlay from './selection-overlay.vue'

const props = defineProps<{
  page: PageNode
  offsetX: number
  offsetY: number
  pxPerMm: number
}>()

const store = useEditorStore()

function round(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * 画布展示元素：开启「数据预览」时按示例数据解析绑定表达式后渲染。
 * 节点 id 保持不变，交互（移动 / 选择 / 属性面板）仍作用于真实节点；
 * 循环区块成员在画布上只示意首副本（copy #0 注入 items[0] 上下文）。
 */
const displayElements = computed<ElementNode[]>(() => {
  if (!store.settings.previewWithData) {
    return props.page.elements
  }
  const input = buildSampleInput(store.document)
  const context = createDataContext(input)
  const warnings = new WarningCollector()
  const groups = store.document.repeatGroups ?? []
  const pageGroups = groups.filter(group => group.pageId === props.page.id)
  const collectionCache = new Map<string, unknown[]>()
  return props.page.elements.map((node) => {
    const group = pageGroups.find(item => item.elementIds.includes(node.id))
    let renderContext = context
    if (group && group.collection) {
      let items = collectionCache.get(group.id)
      if (!items) {
        const resolved = resolvePath(context, group.collection)
        items = Array.isArray(resolved) ? resolved : []
        collectionCache.set(group.id, items)
      }
      if (items.length > 0) {
        renderContext = createChildContext(context, { collectionPath: group.collection, item: items[0], index: 0 })
      }
    }
    return resolveElementNode(node, renderContext, warnings)
  })
})

const draftHere = computed<ElementNode | null>(() => {
  return store.draftPageId === props.page.id ? store.draftElement : null
})

const snapLinesHere = computed(() => {
  return store.snapLines.pageId === props.page.id ? store.snapLines : null
})

const marqueeHere = computed(() => {
  return store.marquee && store.marquee.pageId === props.page.id ? store.marquee : null
})

const gridStyle = computed(() => {
  const sizePx = store.settings.gridSize * props.pxPerMm
  return {
    backgroundImage: `linear-gradient(to right, rgba(120, 120, 255, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(120, 120, 255, 0.16) 1px, transparent 1px)`,
    backgroundSize: `${sizePx}px ${sizePx}px`,
  }
})

function onSurfacePointerDown(event: PointerEvent): void {
  if (event.button === 1 || store.spacePanning) {
    return
  }
  store.setActivePage(props.page.id)
  store.closeContextMenu()
  if (event.button !== 0) {
    return
  }
  if (store.activeTool === 'select') {
    beginMarqueeDrag(event, props.page)
    return
  }
  const toolDefinition = store.activeTool.startsWith('element:')
    ? elementRegistry.get(store.activeTool.slice('element:'.length))
    : undefined
  if (toolDefinition) {
    // 选区操作优先于任何工具：指针位于选择框内时只触发移动（缩放/旋转由选框手柄自行处理）
    const bounds = pageSelectionBounds()
    if (bounds && rectContainsPoint(bounds, pagePointFromEvent(event))) {
      const target = pageSelectionNodes()[0]
      if (target) {
        beginMoveDrag(event, target.id, props.page)
        return
      }
    }
    beginCreateDrag(event, toolDefinition.type, props.page)
  }
}

/** 当前页上被选中的可见元素 */
function pageSelectionNodes(): ElementNode[] {
  const ids = new Set(props.page.elements.map(node => node.id))
  return store.selectedNodes.filter(node => node.visible && ids.has(node.id))
}

function pageSelectionBounds(): Rect | null {
  const nodes = pageSelectionNodes()
  if (nodes.length === 0) {
    return null
  }
  return unionRects(nodes.map(node => rotatedAabb({ x: node.x, y: node.y, width: node.width, height: node.height }, node.rotation)))
}

/** 指针事件 → 页面毫米坐标 */
function pagePointFromEvent(event: PointerEvent): Point {
  const rectBox = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return {
    x: (event.clientX - rectBox.left) / props.pxPerMm,
    y: (event.clientY - rectBox.top) / props.pxPerMm,
  }
}

function onSurfaceContextMenu(event: MouseEvent): void {
  store.setActivePage(props.page.id)
  store.openContextMenu(event.clientX, event.clientY, [
    { type: 'item', label: '粘贴', icon: 'paste', disabled: store.clipboard.length === 0, action: () => store.pasteClipboard() },
    { type: 'item', label: '全选', icon: 'select', action: () => store.selectAll() },
    { type: 'divider' },
    { type: 'item', label: '页面设置…', icon: 'sliders', action: () => store.openDialog('page', props.page.id) },
    { type: 'item', label: '复制页面', icon: 'copy', action: () => store.copyPage(props.page.id) },
    { type: 'item', label: '删除页面', icon: 'trash', danger: true, disabled: store.document.pages.length <= 1, action: () => store.removePage(props.page.id) },
  ])
}

/** 拖入图片文件直接生成图片元素 */
async function onImageDrop(event: DragEvent): Promise<void> {
  const file = event.dataTransfer?.files?.[0]
  if (!file || !file.type.startsWith('image/')) {
    return
  }
  event.preventDefault()
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(String(reader.result))
    }
    reader.readAsDataURL(file)
  })
  const image = await imageToDataUrl(dataUrl)
  const aspect = await imageSizeAspect(dataUrl)
  const maxWidth = props.page.width * 0.6
  const width = Math.min(maxWidth, props.page.width / 2)
  const height = width / (aspect || 1)
  const rect = event.currentTarget as HTMLElement
  const rectBox = rect.getBoundingClientRect()
  const x = (event.clientX - rectBox.left) / props.pxPerMm
  const y = (event.clientY - rectBox.top) / props.pxPerMm
  const node = store.addElement('image', {
    x: Math.max(0, x - width / 2),
    y: Math.max(0, y - height / 2),
    width,
    height: Math.min(height, props.page.height - 4),
  }, props.page.id)
  if (node && image) {
    store.updateProps(node.id, { src: dataUrl }, { history: false })
    store.pushHistory()
  }
}

function imageSizeAspect(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      resolve(image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1)
    }
    image.onerror = () => {
      resolve(1)
    }
    image.src = dataUrl
  })
}
</script>
