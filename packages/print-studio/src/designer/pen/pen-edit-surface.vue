<script setup lang="ts">
import { cloneDeep } from 'es-toolkit'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import type { Point } from '@/core/geometry'
import type { ElementNode } from '@/core/types'
import type { CanvasElementEdit } from '@/designer/interactions/canvas-element'
import type { PenAnchor } from '@/elements/pen/geometry'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { clientToGlobal } from '@/core/coordinate-space'
import { useEditorContext } from '@/designer/context/editor-context'
import { beginCanvasElementEdit } from '@/designer/interactions/canvas-element'
import {
  createPenPageTransform,
  penPathData,
  readPenPath,
} from '@/elements/pen/geometry'

import type { PenControl } from './editing-geometry'

import {
  createPenEditPatch,
  movePenControl,
  penPointFromPage,
} from './editing-geometry'
import { penTrans } from './locale'

const props = defineProps<{
  node: ElementNode
  surface: HTMLElement
}>()
const ctx = useEditorContext()
const store = ctx.store()
const svg = ref<SVGSVGElement>()
const drag = shallowRef<{
  anchors: PenAnchor[]
  control: PenControl
  edit: CanvasElementEdit
  index: number
  node: ElementNode
  origin: Point
  pointerId: number
  pullHandles: boolean
}>()
const pxPerMm = computed(() => store.view.pxPerMm)
const pageAnchors = computed(() => {
  const path = readPenPath(props.node.props)
  const { toPage } = createPenPageTransform(props.node, path)
  return path.anchors.map((anchor) => {
    return {
      incoming: toPage(anchor.incoming),
      outgoing: toPage(anchor.outgoing),
      point: toPage(anchor.point),
    }
  })
})
const commandPrefix = `pen.edit.${props.node.id}`
let releaseCommands: (() => void) | undefined

useKeyboardShortcuts(
  [
    { run: () => execute('cancel'), shortcut: 'Escape' },
    { run: () => execute('finish'), shortcut: 'Enter' },
  ],
  { enabled: () => !!drag.value, target: svg },
)

function execute(action: string): void {
  void ctx.commands.dispatch(`${commandPrefix}.${action}`)
}

function pagePoint(event: PointerEvent): Point {
  return clientToGlobal(
    props.surface.getBoundingClientRect(),
    { x: event.clientX, y: event.clientY },
    pxPerMm.value,
  )
}

function releasePointer(pointerId: number): void {
  if (svg.value?.hasPointerCapture(pointerId)) {
    svg.value.releasePointerCapture(pointerId)
  }
}

function finish(keep: boolean): void {
  const current = drag.value
  if (!current) {
    return
  }
  drag.value = undefined
  try {
    if (keep) {
      current.edit.finish()
    } else {
      current.edit.cancel()
    }
  } finally {
    releasePointer(current.pointerId)
  }
}

function onPointerDown(
  event: PointerEvent,
  index: number,
  control: PenControl,
): void {
  if (event.button !== 0 || store.view.spacePanning || drag.value) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  const edit = beginCanvasElementEdit(store, props.node.id)
  if (!edit) {
    return
  }
  const pullHandles = control === 'point' && event.altKey
  drag.value = {
    anchors: readPenPath(props.node.props).anchors,
    control: pullHandles ? 'outgoing' : control,
    edit,
    index,
    node: cloneDeep(props.node),
    origin: penPointFromPage(props.node, pagePoint(event)),
    pointerId: event.pointerId,
    pullHandles,
  }
  svg.value?.focus({ preventScroll: true })
  svg.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  const current = drag.value
  if (
    !current ||
    event.pointerId !== current.pointerId ||
    store.view.spacePanning
  ) {
    return
  }
  const point = penPointFromPage(current.node, pagePoint(event))
  const anchor = current.anchors[current.index]
  const target = {
    x: anchor[current.control].x + point.x - current.origin.x,
    y: anchor[current.control].y + point.y - current.origin.y,
  }
  const anchors = current.anchors.map((anchor, index) => {
    return index === current.index
      ? movePenControl(
          anchor,
          current.control,
          target,
          event.altKey && !current.pullHandles,
        )
      : anchor
  })
  if (!current.edit.update(createPenEditPatch(current.node, anchors))) {
    finish(false)
  }
}

function onPointerUp(event: PointerEvent): void {
  if (event.pointerId === drag.value?.pointerId) {
    safelyRun(() => finish(true))
  }
}

function onPointerCancel(event: PointerEvent): void {
  if (event.pointerId === drag.value?.pointerId) {
    finish(false)
  }
}

function safelyRun(action: () => void): void {
  try {
    action()
  } catch (error) {
    try {
      finish(false)
    } finally {
      void ctx.errors.capture(error, { source: 'canvas.pen.edit' })
    }
  }
}

onMounted(() => {
  releaseCommands = ctx.commands.registerScoped([
    {
      id: `${commandPrefix}.cancel`,
      run: () => finish(false),
      get title() {
        return penTrans('cancelEdit')
      },
    },
    {
      id: `${commandPrefix}.finish`,
      run: () => finish(true),
      get title() {
        return penTrans('finishEdit')
      },
    },
  ])
})
onBeforeUnmount(() => {
  try {
    finish(false)
  } finally {
    releaseCommands?.()
  }
})
</script>

<template>
  <svg
    ref="svg"
    data-pen-edit-overlay
    class="pen-edit-surface"
    width="100%"
    height="100%"
    tabindex="-1"
    :aria-label="penTrans('editHelp')"
    @pointermove="safelyRun(() => onPointerMove($event))"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerCancel"
  >
    <title>{{ penTrans('editHelp') }}</title>
    <g :transform="`scale(${pxPerMm})`">
      <path
        :d="penPathData(pageAnchors, node.props.closed === true)"
        fill="none"
        stroke="var(--color-pen-control)"
        :stroke-width="1 / pxPerMm"
      />
      <g v-for="(anchor, index) in pageAnchors" :key="index">
        <line
          :x1="anchor.incoming.x"
          :y1="anchor.incoming.y"
          :x2="anchor.outgoing.x"
          :y2="anchor.outgoing.y"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
        />
        <circle
          v-for="control in ['incoming', 'outgoing'] as const"
          :key="control"
          :data-pen-control="control"
          :data-anchor-index="index"
          class="pen-edit-surface__control cursor-move"
          :cx="anchor[control].x"
          :cy="anchor[control].y"
          :r="4 / pxPerMm"
          fill="var(--color-handle)"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
          @pointerdown="safelyRun(() => onPointerDown($event, index, control))"
        />
        <rect
          data-pen-control="point"
          :data-anchor-index="index"
          class="pen-edit-surface__control cursor-move"
          :x="anchor.point.x - 4 / pxPerMm"
          :y="anchor.point.y - 4 / pxPerMm"
          :width="8 / pxPerMm"
          :height="8 / pxPerMm"
          fill="var(--color-pen-control)"
          stroke="var(--color-handle)"
          :stroke-width="1 / pxPerMm"
          @pointerdown="safelyRun(() => onPointerDown($event, index, 'point'))"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.pen-edit-surface {
  position: absolute;
  inset: 0;
  z-index: calc(var(--z-index-canvas-selection-handle, 8) + 1);
  overflow: visible;
  outline: none;
  pointer-events: none;
}
.pen-edit-surface__control {
  pointer-events: all;
  touch-action: none;
}
</style>
