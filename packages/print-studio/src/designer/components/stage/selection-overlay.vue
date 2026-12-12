<script setup lang="ts">
import { computed } from 'vue'

import type { HandleId, Point } from '../../../core/geometry'
import type { ElementNode, PageNode } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { HANDLE_IDS, isPointNode } from '../../../core/geometry'
import {
  getElementSelectionBox,
  getLayoutBounds,
} from '../../../core/layout-bounds'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { beginMoveDrag } from '../../interactions/move'
import { beginPointDrag } from '../../interactions/point'
import { beginResizeDrag, beginRotateDrag } from '../../interactions/transform'
import { nodeBoxStyle } from './node-style'
import SelectionMember from './selection-member.vue'

const bem = useClassPrefix()

const props = defineProps<{
  displayNodes?: ElementNode[]
  layer?: 'controls' | 'move'
  page: PageNode
  pxPerMm: number
}>()

const store = useEditorContext().store()
const HANDLES = HANDLE_IDS
const CORNER_HANDLES: HandleId[] = ['nw', 'ne', 'se', 'sw']

/** 抓手工具下隐藏操作手柄，把按下事件让给画布平移 */
const handActive = computed(() => {
  return store.view.activeTool === 'hand'
})

const pageSelection = computed<ElementNode[]>(() => {
  const selected = store.selection.getNodesOnPage(props.page.id, {
    visible: true,
  })
  if (!props.displayNodes) {
    return selected
  }
  const displayed = new Map(props.displayNodes.map((node) => [node.id, node]))
  return selected
    .map((node) => displayed.get(node.id) ?? node)
    .filter(
      (node) =>
        node.visible &&
        (!store.elementGroup.isolatedIds ||
          store.elementGroup.isolatedIds.has(node.id)),
    )
})

const singleBoxStyle = useElementRegistryQuery((elements) => {
  const [node] = pageSelection.value
  if (pageSelection.value.length !== 1 || !node) {
    return {}
  }
  return nodeBoxStyle(
    { ...getElementSelectionBox(node, elements), rotation: node.rotation },
    props.pxPerMm,
  )
})

/** 关键对象：多选时作为对齐 / 分布的不动参照，单独加粗描边 */
const keyId = computed(() => store.selection.keyId)

const hasGroups = computed(() => store.selection.groups.length > 0)
const selectionMembers = computed(() =>
  hasGroups.value
    ? pageSelection.value.filter((node) => node.id === keyId.value)
    : pageSelection.value,
)
const keyGroupBoxStyle = useElementRegistryQuery((elements) => {
  if (!store.selection.groups.some((group) => group.id === keyId.value)) {
    return undefined
  }
  const unit = store.selection.units.find((entry) => entry.id === keyId.value)
  const ids = new Set(unit?.nodes.map((node) => node.id))
  const bounds = getLayoutBounds(
    pageSelection.value.filter((node) => ids.has(node.id)),
    elements,
  )
  return bounds ? nodeBoxStyle(bounds, props.pxPerMm) : undefined
})
const moveTarget = computed(() => {
  const movable = new Set(store.selection.unlockedNodes.map((node) => node.id))
  return pageSelection.value.find((node) => movable.has(node.id))
})

/** 单选且为点驱动元素时的节点与顶点快照 */
const pointNode = computed<ElementNode | null>(() => {
  const node = pageSelection.value[0]
  return node && isPointNode(node) ? node : null
})

const pointPoints = computed<null | Point[]>(() => {
  return pointNode.value?.points ?? null
})

/** 高亮线 SVG：铺满整个页面 surface，线按页面像素坐标绘制（避免退化包围盒的 viewBox 问题） */
const pointSvgStyle = computed<Record<string, string>>(() => {
  return {
    height: `${props.page.height * props.pxPerMm}px`,
    left: '0px',
    top: '0px',
    width: `${props.page.width * props.pxPerMm}px`,
  }
})

const multiBoxStyle = useElementRegistryQuery((elements) => {
  if (pageSelection.value.length < (hasGroups.value ? 1 : 2)) {
    return {}
  }
  const bounds = getLayoutBounds(pageSelection.value, elements)
  return bounds ? nodeBoxStyle(bounds, props.pxPerMm) : {}
})

const HANDLE_POSITIONS: Record<
  HandleId,
  { cursor: string; left: string; top: string }
> = {
  e: { cursor: 'ew-resize', left: '100%', top: '50%' },
  n: { cursor: 'ns-resize', left: '50%', top: '0%' },
  ne: { cursor: 'nesw-resize', left: '100%', top: '0%' },
  nw: { cursor: 'nwse-resize', left: '0%', top: '0%' },
  s: { cursor: 'ns-resize', left: '50%', top: '100%' },
  se: { cursor: 'nwse-resize', left: '100%', top: '100%' },
  sw: { cursor: 'nesw-resize', left: '0%', top: '100%' },
  w: { cursor: 'ew-resize', left: '0%', top: '50%' },
}

/** 顶点手柄样式：直接按页面坐标定位（手柄脱离包围盒文档流，锚在页面 surface 上） */
function pointHandleStyle(point: Point): Record<string, string> {
  return {
    cursor: 'move',
    left: `${point.x * props.pxPerMm}px`,
    top: `${point.y * props.pxPerMm}px`,
    transform: 'translate(-50%, -50%)',
  }
}

function onPointDown(event: PointerEvent, index: number): void {
  const node = pointNode.value
  if (node) {
    beginPointDrag(store, event, node.id, index, props.page)
  }
}

function onMoveDown(event: PointerEvent): void {
  if (event.button !== 0 || handActive.value || store.view.spacePanning) {
    return
  }
  const node = moveTarget.value
  if (!node) {
    return
  }

  event.stopPropagation()
  event.preventDefault()
  store.scope.activate(props.page.id)
  beginMoveDrag(store, event, node.id, props.page, { selectOnClick: false })
}

function handleStyle(handleId: HandleId): Record<string, string> {
  const position = HANDLE_POSITIONS[handleId]
  return {
    cursor: position.cursor,
    left: position.left,
    top: position.top,
    transform: 'translate(-50%, -50%)',
  }
}

function onResizeDown(event: PointerEvent, handleId: HandleId): void {
  beginResizeDrag(store, event, handleId, props.page)
}

function onRotateDown(event: PointerEvent): void {
  const node = pageSelection.value[0]
  if (node) {
    beginRotateDrag(store, event, node.id, props.page)
  }
}
</script>

<template>
  <template v-if="layer === 'move'">
    <div
      v-if="
        moveTarget &&
        !handActive &&
        !store.view.spacePanning &&
        (hasGroups || pageSelection.length > 1 || !pointNode)
      "
      data-test-part="selection-overlay__move"
      class="absolute -z-1 cursor-move"
      :class="bem('selection-overlay__move')"
      :style="
        hasGroups || pageSelection.length > 1 ? multiBoxStyle : singleBoxStyle
      "
      @pointerdown="onMoveDown"
    ></div>
  </template>
  <template
    v-else-if="!hasGroups && pageSelection.length === 1 && pageSelection[0]"
  >
    <!-- 点驱动元素（线等）：只画图形高亮 + 顶点手柄，没有定界框与旋转手柄 -->
    <template v-if="pointNode && pointPoints">
      <svg
        class="pointer-events-none absolute z-canvas-selection overflow-visible"
        :style="pointSvgStyle"
      >
        <line
          :x1="pointPoints[0].x * pxPerMm"
          :y1="pointPoints[0].y * pxPerMm"
          :x2="pointPoints[1].x * pxPerMm"
          :y2="pointPoints[1].y * pxPerMm"
          stroke="var(--color-accent)"
          stroke-width="1.5"
          class="cursor-move"
          :pointer-events="pointNode.locked || handActive ? 'none' : 'stroke'"
          @pointerdown="onMoveDown"
        />
      </svg>
      <template v-if="!pointNode.locked && store.view.activeTool !== 'hand'">
        <div
          v-for="(point, index) in pointPoints"
          :key="index"
          class="pointer-events-auto absolute z-canvas-selection-handle h-2.5 w-2.5 border border-accent bg-handle hover:bg-accent/20"
          :style="pointHandleStyle(point)"
          :title="trans('designer.selectionOverlay.dragEndpointTitle')"
          @pointerdown.stop.prevent="onPointDown($event, index)"
        ></div>
      </template>
    </template>

    <!-- 定界框元素：选框 + 缩放手柄 + 旋转手柄 -->
    <div
      v-else
      class="pointer-events-none absolute z-canvas-selection"
      :style="singleBoxStyle"
    >
      <svg class="absolute inset-0 h-full w-full overflow-visible">
        <rect
          width="100%"
          height="100%"
          fill="none"
          stroke="var(--color-accent)"
          class="cursor-move"
          :pointer-events="
            pageSelection[0].locked || handActive ? 'none' : 'stroke'
          "
          @pointerdown="onMoveDown"
        />
      </svg>
      <!-- 抓手工具下手柄让位给画布平移，仅保留选中框 -->
      <template
        v-if="!pageSelection[0].locked && store.view.activeTool !== 'hand'"
      >
        <div
          v-for="handleId in HANDLES"
          :key="handleId"
          class="pointer-events-auto absolute h-2 w-2 border border-accent bg-handle"
          :style="handleStyle(handleId)"
          @pointerdown.stop.prevent="onResizeDown($event, handleId)"
        ></div>
        <!-- 仅作定位锚点，不能捕获指针：否则 1px 命中区恰好压住北手柄中心，拖动会失效 -->
        <div
          class="pointer-events-none absolute left-1/2 h-px w-px"
          :style="{ top: 0, marginLeft: '-0.5px' }"
        >
          <div
            class="pointer-events-auto absolute h-4 w-4 -translate-x-1/2 -translate-y-6 cursor-grab rounded-full border border-accent bg-handle hover:bg-accent/20"
            :style="{ left: 0, top: 0 }"
            :title="trans('designer.selectionOverlay.rotateTitle')"
            @pointerdown.stop.prevent="onRotateDown"
          ></div>
        </div>
      </template>
    </div>
  </template>

  <template
    v-else-if="pageSelection.length > 1 || (hasGroups && pageSelection.length)"
  >
    <!-- 成员标识按节点隔离渲染 -->
    <selection-member
      v-for="node in selectionMembers"
      :key="node.id"
      :is-key="node.id === keyId"
      :node="node"
      :page="page"
      :px-per-mm="pxPerMm"
    />
    <div
      v-if="keyGroupBoxStyle"
      class="pointer-events-none absolute z-canvas-selection-member border-2 border-accent"
      :style="keyGroupBoxStyle"
    ></div>
    <!-- 整体包围盒 + 角手柄（多选不支持旋转） -->
    <div
      class="pointer-events-none absolute z-canvas-selection"
      :style="multiBoxStyle"
    >
      <svg class="absolute inset-0 h-full w-full overflow-visible">
        <rect
          width="100%"
          height="100%"
          fill="none"
          stroke="var(--color-accent)"
          stroke-dasharray="4 3"
          class="cursor-move"
          :pointer-events="handActive ? 'none' : 'stroke'"
          @pointerdown="onMoveDown"
        />
      </svg>
      <div
        v-for="handleId in handActive || hasGroups ? [] : CORNER_HANDLES"
        :key="handleId"
        class="pointer-events-auto absolute h-2 w-2 border border-accent bg-handle"
        :style="handleStyle(handleId)"
        @pointerdown.stop.prevent="onResizeDown($event, handleId)"
      ></div>
    </div>
  </template>
</template>
