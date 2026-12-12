<script setup lang="ts">
import { computed, ref } from 'vue'

import type { Point } from '../../../core/geometry'
import type { ElementNode, PageNode } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { clientToGlobal } from '../../../core/coordinate-space'
import {
  resolveTemplateBackground,
  resolveTemplateBase,
} from '../../../core/document-model'
import { hitTestNode } from '../../../core/element-registry'
import { getPageContentRect } from '../../../core/page-layout'
import { resolvePageBackground } from '../../../core/render/color'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { pasteMenuEntries } from '../../commands/paste-commands'
import { useEditorContext } from '../../context/editor-context'
import { beginCreateDrag } from '../../interactions/create'
import { beginMarqueeDrag } from '../../interactions/marquee'
import { beginMoveDrag } from '../../interactions/move'
import { importElementFile } from '../../services/element-drop'
import { getStageService } from '../../services/stage-service'
import { findToolById } from '../../tools'
import ElementRenderer from './element-renderer.vue'
import FollowOverlay from './follow-overlay.vue'
import GuidesLayer from './guides-layer.vue'
import MarqueeOverlay from './marquee-overlay.vue'
import RepeatOverlay from './repeat-overlay.vue'
import SelectionOverlay from './selection-overlay.vue'
import { useElementSurfaces } from './use-element-surfaces'

const bem = useClassPrefix()

const props = defineProps<{
  offsetX: number
  offsetY: number
  page: PageNode
  pxPerMm: number
}>()

const ctx = useEditorContext()
const store = ctx.store()
const { commands } = ctx
const surface = ref<HTMLElement>()
const { creationSurface, editSurface } = useElementSurfaces(() => props.page)

const LABEL_HEIGHT_PX = 17
const LABEL_PAGE_GAP_PX = 2
const labelStyle = {
  bottom: `calc(100% + ${LABEL_PAGE_GAP_PX}px)`,
  height: `${LABEL_HEIGHT_PX}px`,
  lineHeight: `${LABEL_HEIGHT_PX}px`,
}

const labelClearanceMm = computed(() => {
  const { offsetX, offsetY, page } = props
  let clearance = offsetY

  for (const layout of store.view.pageLayouts) {
    if (
      layout.y >= offsetY ||
      layout.x >= offsetX + page.width ||
      layout.x + layout.page.width <= offsetX
    ) {
      continue
    }

    clearance = Math.min(clearance, offsetY - layout.y - layout.page.height)
  }

  return clearance
})

const showPageLabel = computed(() => {
  // Keep the fixed-size label clear of both page outlines.
  const requiredHeight = LABEL_HEIGHT_PX + 2 * LABEL_PAGE_GAP_PX
  return labelClearanceMm.value * props.pxPerMm >= requiredHeight
})

/**
 * 画布展示元素：开启「数据预览」时按示例数据解析绑定表达式后渲染。
 * 节点 id 保持不变，交互（移动 / 选择 / 属性面板）仍作用于真实节点；
 * 循环区块成员在画布上只示意首副本（copy #0 注入 items[0] 上下文）。
 */
const displayElements = computed<ElementNode[]>(() => {
  return (
    store.canvas.getPage(props.page.id)?.elements ??
    store.canvas.resolve(props.page, props.page.elements)
  ).filter(
    (node) =>
      !store.elementGroup.isolatedIds ||
      store.elementGroup.isolatedIds.has(node.id),
  )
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
  if (
    store.elementGroup.isolated ||
    !template ||
    template.page.elements.length === 0
  ) {
    return []
  }
  return store.canvas.resolve(props.page, template.page.elements)
})

/** 页面有效背景：模板指定背景实时生效；模板编辑画布显示自身（模板）背景 */
const surfaceBackground = computed(() => {
  const template = store.template.resolveEditingPage(props.page.id)
  if (template) {
    return resolveTemplateBackground(template)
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

const gridStyle = computed(() => {
  const sizePx = store.view.settings.gridSize * props.pxPerMm
  return {
    backgroundImage: `linear-gradient(to right, var(--color-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--color-grid) 1px, transparent 1px)`,
    backgroundSize: `${sizePx}px ${sizePx}px`,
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
  const activeTool = findToolById(store.view.activeTool, ctx.elements)
  if (activeTool?.kind === 'element' && activeTool.elementType) {
    if (creationSurface.value) {
      return
    }
    // 选区操作优先于任何工具：指针位于选中元素本体上时只触发移动
    // （缩放/旋转由选框手柄自行处理；线等点驱动元素按图形本体命中而非包围盒）
    const target = pageSelectionNodes().find((node) => {
      return hitTestNode(node, pagePointFromEvent(event), ctx.elements)
    })
    if (target) {
      beginMoveDrag(store, event, target.id, props.page)
      return
    }
    beginCreateDrag(store, event, activeTool.elementType, props.page, ctx)
  }
}

/** 当前页上被选中的可见元素 */
function pageSelectionNodes(): ElementNode[] {
  return displayElements.value.filter(
    (node) => node.visible && store.selection.has(node.id),
  )
}

/** 指针事件 → 页面毫米坐标 */
function pagePointFromEvent(event: MouseEvent): Point {
  const rectBox = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return clientToGlobal(
    rectBox,
    { x: event.clientX, y: event.clientY },
    props.pxPerMm,
  )
}

function onSurfaceContextMenu(event: MouseEvent): void {
  store.scope.activate(props.page.id)
  const cursor = getStageService(store).contentMmFromClient(
    event.clientX,
    event.clientY,
    store.view.zoom,
  )
  const editItems = commandMenuItems(
    commands,
    [...pasteMenuEntries(cursor), 'edit.selectAll'],
    execute,
  )
  if (store.template.isContainer(props.page.id)) {
    // 模板编辑画布：仅编辑类条目（页面设置 / 复制 / 删除不适用）
    store.ui.openContextMenu(event.clientX, event.clientY, [
      ...editItems,
      { type: 'divider' },
      ...commandMenuItems(
        commands,
        [{ args: [props.page.id], id: 'template.pageSetup' }],
        execute,
      ),
    ])
    return
  }
  store.ui.openContextMenu(event.clientX, event.clientY, [
    ...editItems,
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

function onLabelPointerDown(event: PointerEvent): void {
  if (
    event.button === 0 &&
    !store.view.spacePanning &&
    store.view.activeTool !== 'hand'
  ) {
    event.stopPropagation()
  }
}

async function onFileDrop(event: DragEvent): Promise<void> {
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    return
  }
  event.preventDefault()
  await importElementFile(ctx, file, props.page, pagePointFromEvent(event))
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
      v-if="showPageLabel"
      class="absolute inset-x-0 flex cursor-pointer items-center justify-between gap-2 overflow-hidden px-0.5 text-[14px] text-ink-dim select-none"
      :style="labelStyle"
      :title="pageLabel"
      @pointerdown="onLabelPointerDown"
      @dblclick.stop="
        execute(
          isTemplateEditing ? 'template.pageSetup' : 'file.pageSetup',
          page.id,
        )
      "
    >
      <span class="min-w-0 truncate" :class="{ 'text-accent': isActivePage }">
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
      ref="surface"
      data-test-part="page-surface"
      class="absolute inset-0 isolate [box-shadow:0_2px_18px_var(--color-shadow)]"
      :data-page-surface="page.id"
      :class="[
        bem('page-surface'),
        {
          'outline outline-1 outline-selection-border': isActivePage,
        },
      ]"
      :style="{ background: resolvePageBackground(surfaceBackground) }"
      @pointerdown="onSurfacePointerDown"
      @contextmenu.prevent="onSurfaceContextMenu"
      @dragover.prevent
      @drop="onFileDrop"
    >
      <selection-overlay
        layer="move"
        :display-nodes="displayElements"
        :page="page"
        :px-per-mm="pxPerMm"
      />

      <div
        data-test-part="page-view__content"
        class="absolute inset-0 overflow-hidden"
        :class="bem('page-view__content')"
      >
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
            v-for="node in templateUnderlay"
            :key="`template-${node.id}`"
            read-only
            :node="node"
            :page="page"
            :px-per-mm="pxPerMm"
          />
        </div>

        <div class="absolute inset-0 isolate z-canvas-content">
          <element-renderer
            v-for="node in displayElements"
            :key="node.id"
            :node="node"
            :page="page"
            :px-per-mm="pxPerMm"
          />
        </div>

        <element-renderer
          v-if="draftHere"
          :node="draftHere"
          :page="page"
          :px-per-mm="pxPerMm"
          is-draft
        />

        <guides-layer :page="page" :px-per-mm="pxPerMm" />

        <div
          v-if="store.view.settings.showMargins && page.margins"
          data-test-part="page-view__margins"
          class="pointer-events-none absolute z-canvas-guide border border-dashed border-accent/60"
          :class="bem('page-view__margins')"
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
              background: 'var(--color-snap)',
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
              background: 'var(--color-snap)',
            }"
          ></div>
        </template>

        <marquee-overlay :page="page" :px-per-mm="pxPerMm" />
      </div>

      <selection-overlay
        :display-nodes="displayElements"
        :page="page"
        :px-per-mm="pxPerMm"
      />
      <template v-if="surface">
        <component
          :is="creationSurface.component"
          v-if="creationSurface"
          :key="creationSurface.type"
          :page-id="page.id"
          :surface="surface"
        />
        <component
          :is="editSurface.component"
          v-else-if="editSurface"
          :key="editSurface.node.id"
          :node="editSurface.node"
          :surface="surface"
        />
      </template>
    </div>
  </div>
</template>
