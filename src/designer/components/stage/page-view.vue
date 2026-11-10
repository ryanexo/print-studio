<script setup lang="ts">
import { computed } from 'vue'

import type { Point } from '@/core/geometry'
import type { ElementNode, PageNode } from '@/core/types'

import {
  createChildContext,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from '@/core/data-context'
import { buildSampleInput } from '@/core/data-source'
import {
  resolveTemplateBase,
  resolveTemplateInheritance,
} from '@/core/document-model'
import {
  createDocumentDataContext,
  resolveDocumentVariableNode,
} from '@/core/document-variable-resolver'
import { hitTestNode } from '@/core/element-registry'
import { resolvePageExtensionNode } from '@/core/page-extensions'
import { getPageContentRect } from '@/core/page-layout'
import { resolvePageBackground } from '@/core/render/color'
import { PX_PER_MM } from '@/core/units'
import { commandMenuItems } from '@/designer/commands/menu-adapter'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginCreateDrag } from '@/designer/interactions/create'
import { beginMarqueeDrag } from '@/designer/interactions/marquee'
import { beginMoveDrag } from '@/designer/interactions/move'
import { importElementFile } from '@/designer/services/element-drop'
import { trans } from '@/locales/runtime'

import ElementRenderer from './element-renderer.vue'
import FollowOverlay from './follow-overlay.vue'
import GuidesLayer from './guides-layer.vue'
import RepeatOverlay from './repeat-overlay.vue'
import SelectionOverlay from './selection-overlay.vue'

const props = defineProps<{
  offsetX: number
  offsetY: number
  page: PageNode
  pxPerMm: number
}>()

const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx

/** 页面标题基准尺寸（zoom = 1 时的 CSS 像素），随 pxPerMm 与画布同比例缩放 */
const LABEL_FONT_BASE_PX = 10
const LABEL_TOP_BASE_PX = 16

/** 标题字号随缩放等比变化，避免低倍率时标签盖住上方页面、高倍率时相对页面过小 */
const labelFontSizePx = computed(() => {
  if (isTemplateEditing.value) {
    return 11
  }
  return (LABEL_FONT_BASE_PX * props.pxPerMm) / PX_PER_MM
})

/** 标题与页面顶部的间距同比例缩放，保证任何倍率下都落在页面间隙内 */
const labelTopPx = computed(() => {
  if (isTemplateEditing.value) {
    return -24
  }
  return (-LABEL_TOP_BASE_PX * props.pxPerMm) / PX_PER_MM
})

/**
 * 画布展示元素：开启「数据预览」时按示例数据解析绑定表达式后渲染。
 * 节点 id 保持不变，交互（移动 / 选择 / 属性面板）仍作用于真实节点；
 * 循环区块成员在画布上只示意首副本（copy #0 注入 items[0] 上下文）。
 */
const displayElements = computed<ElementNode[]>(() => {
  if (!store.view.settings.previewWithData) {
    return props.page.elements.map(resolveCanvasVariables)
  }
  const input = buildSampleInput(store.document.data)
  const context = createDocumentDataContext(input, canvasVariables.value)
  context.elements = ctx.elements
  const warnings = new WarningCollector()
  const pageGroups = store.repeatGroup.getByPage(props.page.id)
  const collectionCache = new Map<string, unknown[]>()
  return props.page.elements.map((node) => {
    node = resolvePageExtensionNode(store.document.data, node, ctx.elements)
    const group = pageGroups.find((item) => {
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
    return resolveElementNode(node, renderContext, warnings, 'design')
  })
})

/** 模板编辑画布自身不再叠加模板内容（画布渲染的就是模板） */
const isTemplateEditing = computed(() => {
  return store.template.editingId !== null
})

const templatePageNumber = computed(() => {
  return props.page.id === store.template.editingTemplate?.evenPage?.id ? 2 : 1
})

const pageLabel = computed(() => {
  if (store.template.editingTemplate?.facingPages) {
    const side = templatePageNumber.value === 2 ? 'evenPages' : 'oddPages'
    return `${props.page.name} · ${trans(`designer.templateBanner.${side}`)}`
  }
  return props.page.name
})

/**
 * 模板垫层：页面引用的模板元素实时渲染在页面元素下方（InDesign 主页语义），
 * pointer-events 关闭故不可选中；数据预览开启时与页面元素同管线解析绑定。
 */
const templateUnderlay = computed<ElementNode[]>(() => {
  let template = store.template.resolveFor(props.page)
  if (isTemplateEditing.value) {
    const editingTemplate = store.template.editingTemplate
    template = editingTemplate
      ? resolveTemplateBase(
          store.document.data,
          editingTemplate,
          templatePageNumber.value,
        )
      : undefined
  }
  if (!template || template.page.elements.length === 0) {
    return []
  }
  if (!store.view.settings.previewWithData) {
    return template.page.elements.map(resolveCanvasVariables)
  }
  const input = buildSampleInput(store.document.data)
  const context = createDocumentDataContext(input, canvasVariables.value)
  context.elements = ctx.elements
  const warnings = new WarningCollector()
  return template.page.elements.map((node) => {
    return resolveElementNode(node, context, warnings, 'design')
  })
})

/** 页面有效背景：模板指定背景实时生效；模板编辑画布显示自身（模板）背景 */
const surfaceBackground = computed(() => {
  if (isTemplateEditing.value) {
    return (
      (store.template.editingTemplate
        ? resolveTemplateInheritance(
            store.document.data,
            store.template.editingTemplate,
            templatePageNumber.value,
          ).background
        : undefined) ??
      props.page.background ??
      '#ffffff'
    )
  }
  return store.template.effectiveBackground(props.page) || '#ffffff'
})

const isActivePage = computed(() => {
  return store.scope.active?.id === props.page.id
})

const draftHere = computed<ElementNode | null>(() => {
  return store.element.draftPageId === props.page.id
    ? store.element.draftElement
    : null
})

const snapLinesHere = computed(() => {
  return store.view.snapLines.pageId === props.page.id
    ? store.view.snapLines
    : null
})

const marqueeHere = computed(() => {
  return store.view.marquee && store.view.marquee.pageId === props.page.id
    ? store.view.marquee
    : null
})

const gridStyle = computed(() => {
  const sizePx = store.view.settings.gridSize * props.pxPerMm
  return {
    backgroundImage: `linear-gradient(to right, rgba(120, 120, 255, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(120, 120, 255, 0.16) 1px, transparent 1px)`,
    backgroundSize: `${sizePx}px ${sizePx}px`,
  }
})

const canvasVariables = computed(() => {
  if (isTemplateEditing.value) {
    return undefined
  }
  return {
    documentName: store.document.data.name,
    now: new Date(),
    pageCount: store.page.list.length,
    pageName: props.page.name,
    pageNumber:
      store.page.list.findIndex((page) => {
        return page.id === props.page.id
      }) + 1,
  }
})

const marginStyle = computed(() => {
  const rect = getPageContentRect(props.page)
  return {
    height: `${rect.height * props.pxPerMm}px`,
    left: `${rect.x * props.pxPerMm}px`,
    top: `${rect.y * props.pxPerMm}px`,
    width: `${rect.width * props.pxPerMm}px`,
  }
})

function resolveCanvasVariables(node: ElementNode): ElementNode {
  node = resolvePageExtensionNode(store.document.data, node, ctx.elements)
  const variables = canvasVariables.value
  const skipKeys = new Set(ctx.elements.get(node.type)?.previewExpressionKeys)

  return variables
    ? resolveDocumentVariableNode(
        node,
        variables,
        new WarningCollector(),
        skipKeys,
      )
    : node
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function onSurfacePointerDown(event: PointerEvent): void {
  if (event.button === 1 || store.view.spacePanning) {
    return
  }
  store.scope.activate(props.page.id)
  store.ui.closeContextMenu()
  if (event.button !== 0) {
    return
  }
  if (store.view.activeTool === 'select') {
    beginMarqueeDrag(store, event, props.page)
    return
  }
  const toolDefinition = store.view.activeTool.startsWith('element:')
    ? ctx.elements.get(store.view.activeTool.slice('element:'.length))
    : undefined
  if (toolDefinition) {
    // 选区操作优先于任何工具：指针位于选中元素本体上时只触发移动
    // （缩放/旋转由选框手柄自行处理；线等点驱动元素按图形本体命中而非包围盒）
    const target = pageSelectionNodes().find((node) => {
      return hitTestNode(node, pagePointFromEvent(event), ctx.elements)
    })
    if (target) {
      beginMoveDrag(store, event, target.id, props.page)
      return
    }
    beginCreateDrag(store, event, toolDefinition.type, props.page)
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
  store.scope.activate(props.page.id)
  if (store.template.isContainer(props.page.id)) {
    // 模板编辑画布：仅编辑类条目（页面设置 / 复制 / 删除不适用）
    store.ui.openContextMenu(event.clientX, event.clientY, [
      ...commandMenuItems(commands, ['edit.paste', 'edit.selectAll'], execute),
      { type: 'divider' },
      ...commandMenuItems(
        commands,
        [{ args: [props.page.id], id: 'template.pageSetup' }],
        execute,
      ),
    ])
    return
  }
  store.page.setActive(props.page.id)
  store.ui.openContextMenu(event.clientX, event.clientY, [
    ...commandMenuItems(commands, ['edit.paste', 'edit.selectAll'], execute),
    { type: 'divider' },
    ...commandMenuItems(
      commands,
      [
        { args: [props.page.id], id: 'file.pageSetup' },
        { args: [props.page.id], id: 'page.applyTemplate' },
        { args: [props.page.id], id: 'page.copy' },
        { args: [props.page.id], id: 'page.remove' },
      ],
      execute,
    ),
  ])
}

function execute(id: string, ...args: unknown[]): void {
  void commands.dispatch(id, ...args)
}

async function onFileDrop(event: DragEvent): Promise<void> {
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    return
  }
  event.preventDefault()
  const surface = event.currentTarget as HTMLElement
  const rectBox = surface.getBoundingClientRect()
  const x = (event.clientX - rectBox.left) / props.pxPerMm
  const y = (event.clientY - rectBox.top) / props.pxPerMm
  await importElementFile(ctx, file, props.page, { x, y })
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
      class="absolute left-0 right-0 flex items-center justify-between gap-2 px-0.5 text-ink-dim"
      :style="{ top: `${labelTopPx}px`, fontSize: `${labelFontSizePx}px` }"
    >
      <span
        class="min-w-0 cursor-pointer truncate"
        :class="{ 'text-accent': isActivePage }"
        :title="pageLabel"
        @dblclick.stop="
          execute(
            isTemplateEditing ? 'template.pageSetup' : 'file.pageSetup',
            page.id,
          )
        "
      >
        {{
          trans('designer.pageView.pageSummary', {
            pageName: pageLabel,
            width: round(page.width),
            height: round(page.height),
          })
        }}
      </span>
      <span
        v-if="isTemplateEditing"
        class="shrink-0 whitespace-nowrap text-accent"
      >
        {{ trans('designer.pageView.templateEditingBadge') }}
      </span>
    </div>

    <div
      class="page-surface absolute inset-0 isolate shadow-[0_2px_18px_rgba(0,0,0,0.45)]"
      :data-page-surface="page.id"
      :class="{
        'outline outline-1 outline-accent': isActivePage,
      }"
      :style="{ background: resolvePageBackground(surfaceBackground) }"
      @pointerdown="onSurfacePointerDown"
      @contextmenu.prevent="onSurfaceContextMenu"
      @dragover.prevent
      @drop="onFileDrop"
    >
      <selection-overlay layer="move" :page="page" :px-per-mm="pxPerMm" />

      <div class="page-view__content absolute inset-0 overflow-hidden">
        <div
          v-if="store.view.settings.showGrid"
          class="pointer-events-none absolute inset-0"
          :style="gridStyle"
        ></div>

        <!-- 模板垫层：实时引用的模板元素，渲染在页面元素下方且不可交互 -->
        <div
          v-if="templateUnderlay.length > 0"
          class="pointer-events-none absolute inset-0 isolate"
        >
          <element-renderer
            v-for="(node, index) in templateUnderlay"
            :key="`template-${node.id}`"
            read-only
            :node="node"
            :index="index"
            :page="page"
            :px-per-mm="pxPerMm"
          />
        </div>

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

        <div
          v-if="store.view.settings.showMargins && page.margins"
          class="page-view__margins pointer-events-none absolute z-canvas-guide border border-dashed border-accent/60"
          :style="marginStyle"
        ></div>

        <repeat-overlay :page="page" :px-per-mm="pxPerMm" />
        <follow-overlay :page="page" :px-per-mm="pxPerMm" />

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
      </div>

      <selection-overlay :page="page" :px-per-mm="pxPerMm" />
    </div>
  </div>
</template>
