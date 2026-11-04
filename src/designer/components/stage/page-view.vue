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
      class="absolute left-0 right-0 flex items-center justify-between px-0.5 text-ink-dim"
      :style="{ top: `${labelTopPx}px`, fontSize: `${labelFontSizePx}px` }"
    >
      <span
        class="cursor-default"
        :class="{ 'text-accent': store.activePageId === page.id }"
        @dblclick.stop="store.openDialog('page', page.id)"
      >
        {{ page.name }} · {{ round(page.width) }} × {{ round(page.height) }} mm
      </span>
      <span
        class="opacity-0 transition-opacity group-hover/page:opacity-100"
      ></span>
    </div>

    <div
      class="page-surface absolute inset-0 overflow-hidden shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      :class="{
        'outline outline-1 outline-accent': store.activePageId === page.id,
      }"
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
          :style="{
            left: `${x * pxPerMm}px`,
            top: 0,
            bottom: 0,
            width: '1px',
            background: '#f472b6',
          }"
        ></div>
        <div
          v-for="(y, index) in snapLinesHere.h"
          :key="`h-${index}`"
          class="pointer-events-none absolute z-[999]"
          :style="{
            top: `${y * pxPerMm}px`,
            left: 0,
            right: 0,
            height: '1px',
            background: '#f472b6',
          }"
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
import { computed } from 'vue'

import type { Point } from '@/core/geometry'
import type { ElementNode, PageNode } from '@/core/types'

import {
  createChildContext,
  createDataContext,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import { elementRegistry, hitTestNode } from '@/core/element-registry'
import { imageToDataUrl } from '@/core/render/image'
import { PX_PER_MM } from '@/core/units'
import { beginCreateDrag } from '@/designer/interactions/create'
import { beginMarqueeDrag } from '@/designer/interactions/marquee'
import { beginMoveDrag } from '@/designer/interactions/move'
import { useEditorStore } from '@/designer/stores/editor-store'

import ElementRenderer from './element-renderer.vue'
import GuidesLayer from './guides-layer.vue'
import RepeatOverlay from './repeat-overlay.vue'
import SelectionOverlay from './selection-overlay.vue'

const props = defineProps<{
  offsetX: number
  offsetY: number
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorStore()

function round(value: number): number {
  return Math.round(value * 100) / 100
}

/** 页面标题基准尺寸（zoom = 1 时的 CSS 像素），随 pxPerMm 与画布同比例缩放 */
const LABEL_FONT_BASE_PX = 10
const LABEL_TOP_BASE_PX = 16

/** 标题字号随缩放等比变化，避免低倍率时标签盖住上方页面、高倍率时相对页面过小 */
const labelFontSizePx = computed(
  () => (LABEL_FONT_BASE_PX * props.pxPerMm) / PX_PER_MM,
)

/** 标题与页面顶部的间距同比例缩放，保证任何倍率下都落在页面间隙内 */
const labelTopPx = computed(
  () => (-LABEL_TOP_BASE_PX * props.pxPerMm) / PX_PER_MM,
)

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
  const pageGroups = groups.filter((group) => group.pageId === props.page.id)
  const collectionCache = new Map<string, unknown[]>()
  return props.page.elements.map((node) => {
    const group = pageGroups.find((item) => item.elementIds.includes(node.id))
    let renderContext = context
    if (group && group.collection) {
      let items = collectionCache.get(group.id)
      if (!items) {
        const resolved = resolvePath(context, group.collection)
        items = Array.isArray(resolved) ? resolved : []
        collectionCache.set(group.id, items)
      }
      if (items.length > 0) {
        renderContext = createChildContext(context, {
          collectionPath: group.collection,
          index: 0,
          item: items[0],
        })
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
  return store.marquee && store.marquee.pageId === props.page.id
    ? store.marquee
    : null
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
    // 选区操作优先于任何工具：指针位于选中元素本体上时只触发移动
    // （缩放/旋转由选框手柄自行处理；线等点驱动元素按图形本体命中而非包围盒）
    const target = pageSelectionNodes().find((node) =>
      hitTestNode(node, pagePointFromEvent(event)),
    )
    if (target) {
      beginMoveDrag(event, target.id, props.page)
      return
    }
    beginCreateDrag(event, toolDefinition.type, props.page)
  }
}

/** 当前页上被选中的可见元素 */
function pageSelectionNodes(): ElementNode[] {
  const ids = new Set(props.page.elements.map((node) => node.id))
  return store.selectedNodes.filter((node) => node.visible && ids.has(node.id))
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
    {
      action: () => store.pasteClipboard(),
      disabled: store.clipboard.length === 0,
      icon: 'paste',
      label: '粘贴',
      type: 'item',
    },
    {
      action: () => store.selectAll(),
      icon: 'select',
      label: '全选',
      type: 'item',
    },
    { type: 'divider' },
    {
      action: () => store.openDialog('page', props.page.id),
      icon: 'sliders',
      label: '页面设置…',
      type: 'item',
    },
    {
      action: () => store.copyPage(props.page.id),
      icon: 'copy',
      label: '复制页面',
      type: 'item',
    },
    {
      action: () => store.removePage(props.page.id),
      danger: true,
      disabled: store.document.pages.length <= 1,
      icon: 'trash',
      label: '删除页面',
      type: 'item',
    },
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
  const node = store.addElement(
    'image',
    {
      height: Math.min(height, props.page.height - 4),
      width,
      x: Math.max(0, x - width / 2),
      y: Math.max(0, y - height / 2),
    },
    props.page.id,
  )
  if (node && image) {
    store.updateProps(node.id, { src: dataUrl }, { history: false })
    store.pushHistory()
  }
}

function imageSizeAspect(dataUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      resolve(
        image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1,
      )
    }
    image.onerror = () => {
      resolve(1)
    }
    image.src = dataUrl
  })
}
</script>
