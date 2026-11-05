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
import { useEditorContext } from '@/designer/context/editor-context'
import { beginCreateDrag } from '@/designer/interactions/create'
import { beginMarqueeDrag } from '@/designer/interactions/marquee'
import { beginMoveDrag } from '@/designer/interactions/move'
import { trans } from '@/locales/runtime'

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

const store = useEditorContext().store()
const { commands } = useEditorContext()

function round(value: number): number {
  return Math.round(value * 100) / 100
}

/** 页面标题基准尺寸（zoom = 1 时的 CSS 像素），随 pxPerMm 与画布同比例缩放 */
const LABEL_FONT_BASE_PX = 10
const LABEL_TOP_BASE_PX = 16

/** 标题字号随缩放等比变化，避免低倍率时标签盖住上方页面、高倍率时相对页面过小 */
const labelFontSizePx = computed(function () {
  return (LABEL_FONT_BASE_PX * props.pxPerMm) / PX_PER_MM
})

/** 标题与页面顶部的间距同比例缩放，保证任何倍率下都落在页面间隙内 */
const labelTopPx = computed(function () {
  return (-LABEL_TOP_BASE_PX * props.pxPerMm) / PX_PER_MM
})

/**
 * 画布展示元素：开启「数据预览」时按示例数据解析绑定表达式后渲染。
 * 节点 id 保持不变，交互（移动 / 选择 / 属性面板）仍作用于真实节点；
 * 循环区块成员在画布上只示意首副本（copy #0 注入 items[0] 上下文）。
 */
const displayElements = computed<ElementNode[]>(function () {
  if (!store.view.settings.previewWithData) {
    return props.page.elements
  }
  const input = buildSampleInput(store.document.data)
  const context = createDataContext(input)
  const warnings = new WarningCollector()
  const pageGroups = store.repeatGroup.getByPage(props.page.id)
  const collectionCache = new Map<string, unknown[]>()
  return props.page.elements.map(function (node) {
    const group = pageGroups.find(function (item) {
      return item.elementIds.includes(node.id)
    })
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

const draftHere = computed<ElementNode | null>(function () {
  return store.element.draftPageId === props.page.id
    ? store.element.draftElement
    : null
})

const snapLinesHere = computed(function () {
  return store.view.snapLines.pageId === props.page.id
    ? store.view.snapLines
    : null
})

const marqueeHere = computed(function () {
  return store.view.marquee && store.view.marquee.pageId === props.page.id
    ? store.view.marquee
    : null
})

const gridStyle = computed(function () {
  const sizePx = store.view.settings.gridSize * props.pxPerMm
  return {
    backgroundImage: `linear-gradient(to right, rgba(120, 120, 255, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(120, 120, 255, 0.16) 1px, transparent 1px)`,
    backgroundSize: `${sizePx}px ${sizePx}px`,
  }
})

function onSurfacePointerDown(event: PointerEvent): void {
  if (event.button === 1 || store.view.spacePanning) {
    return
  }
  store.page.setActive(props.page.id)
  store.ui.closeContextMenu()
  if (event.button !== 0) {
    return
  }
  if (store.view.activeTool === 'select') {
    beginMarqueeDrag(event, props.page)
    return
  }
  const toolDefinition = store.view.activeTool.startsWith('element:')
    ? elementRegistry.get(store.view.activeTool.slice('element:'.length))
    : undefined
  if (toolDefinition) {
    // 选区操作优先于任何工具：指针位于选中元素本体上时只触发移动
    // （缩放/旋转由选框手柄自行处理；线等点驱动元素按图形本体命中而非包围盒）
    const target = pageSelectionNodes().find(function (node) {
      return hitTestNode(node, pagePointFromEvent(event))
    })
    if (target) {
      beginMoveDrag(event, target.id, props.page)
      return
    }
    beginCreateDrag(event, toolDefinition.type, props.page)
  }
}

/** 当前页上被选中的可见元素 */
function pageSelectionNodes(): ElementNode[] {
  return store.selection.getNodesOnPage(props.page.id, { visible: true })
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
  store.page.setActive(props.page.id)
  store.ui.openContextMenu(event.clientX, event.clientY, [
    {
      action: function () {
        return commands.execute('edit.paste')
      },
      disabled: store.clipboard.isEmpty,
      icon: 'paste',
      label: trans('designer.pageView.pasteLabel'),
      type: 'item',
    },
    {
      action: function () {
        return commands.execute('edit.selectAll')
      },
      icon: 'select',
      label: trans('designer.pageView.selectAllLabel'),
      type: 'item',
    },
    { type: 'divider' },
    {
      action: function () {
        return commands.execute('file.pageSetup', props.page.id)
      },
      icon: 'sliders',
      label: trans('designer.pageView.pageSettingsLabel'),
      type: 'item',
    },
    {
      action: function () {
        return commands.execute('page.copy', props.page.id)
      },
      icon: 'copy',
      label: trans('designer.pageView.duplicatePageLabel'),
      type: 'item',
    },
    {
      action: function () {
        return commands.execute('page.remove', props.page.id)
      },
      danger: true,
      disabled: !store.page.canRemove,
      icon: 'trash',
      label: trans('designer.pageView.deletePageLabel'),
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
  const surface = event.currentTarget as HTMLElement
  const rectBox = surface.getBoundingClientRect()
  const x = (event.clientX - rectBox.left) / props.pxPerMm
  const y = (event.clientY - rectBox.top) / props.pxPerMm
  const dataUrl = await new Promise<string>(function (resolve, reject) {
    const reader = new FileReader()
    reader.onload = function () {
      resolve(String(reader.result))
    }
    reader.onerror = function () {
      reject(
        new Error(
          trans('designer.pageView.imageReadFailed', { fileName: file.name }),
        ),
      )
    }
    reader.readAsDataURL(file)
  })
  const image = await imageToDataUrl(dataUrl)
  const aspect = await imageSizeAspect(dataUrl)
  const maxWidth = props.page.width * 0.6
  const width = Math.min(maxWidth, props.page.width / 2)
  const height = width / (aspect || 1)
  const node = store.element.add(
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
    store.element.updateProps(node.id, { src: dataUrl }, { transient: true })
    store.history.commit()
  }
}

function imageSizeAspect(dataUrl: string): Promise<number> {
  return new Promise(function (resolve) {
    const image = new Image()
    image.onload = function () {
      resolve(
        image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1,
      )
    }
    image.onerror = function () {
      resolve(1)
    }
    image.src = dataUrl
  })
}
</script>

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
        :class="{ 'text-accent': store.page.activeId === page.id }"
        @dblclick.stop="store.ui.openDialog('page', page.id)"
      >
        {{
          trans('designer.pageView.pageSummary', {
            pageName: page.name,
            width: round(page.width),
            height: round(page.height),
          })
        }}
      </span>
      <span
        class="opacity-0 transition-opacity group-hover/page:opacity-100"
      ></span>
    </div>

    <div
      class="page-surface absolute inset-0 isolate overflow-hidden shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      :class="{
        'outline outline-1 outline-accent': store.page.activeId === page.id,
      }"
      :style="{ background: page.background || '#ffffff' }"
      @pointerdown="onSurfacePointerDown"
      @contextmenu.prevent="onSurfaceContextMenu"
      @dragover.prevent
      @drop="onImageDrop"
    >
      <div
        v-if="store.view.settings.showGrid"
        class="pointer-events-none absolute inset-0"
        :style="gridStyle"
      ></div>

      <div class="absolute inset-0 isolate z-canvas-content">
        <element-renderer
          v-for="(node, index) in displayElements"
          :key="node.id"
          :node="node"
          :index="index"
          :page="page"
          :px-per-mm="pxPerMm"
        />
      </div>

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
          class="pointer-events-none absolute z-canvas-snap"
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
          class="pointer-events-none absolute z-canvas-snap"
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
        class="pointer-events-none absolute z-canvas-marquee border border-accent bg-accent/10"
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
