<script setup lang="ts">
import { useMagicKeys } from '@vueuse/core'
import { cloneDeep } from 'es-toolkit'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import type { Point } from '../../../core/geometry'
import type { ElementNode } from '../../../core/types'
import type {
  PenControl,
  PenSegmentHit,
} from '../../../elements/pen/editing-geometry'
import type { PenAnchor } from '../../../elements/pen/geometry'
import type { CanvasElementEdit } from '../../interactions/canvas-element-edit'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { clientToGlobal } from '../../../core/coordinate-space'
import {
  closestPenSegment,
  createPenEditPatch,
  movePenControl,
  penPointFromPage,
  resetPenAnchor,
  splitPenSegment,
} from '../../../elements/pen/editing-geometry'
import {
  createPenPageTransform,
  penPathData,
  readPenPath,
} from '../../../elements/pen/geometry'
import { penTrans } from '../../../elements/pen/locale'
import { useEditorContext } from '../../context/editor-context'
import { beginCanvasElementEdit } from '../../interactions/canvas-element'
import { beginMoveDrag } from '../../interactions/move'

const bem = useClassPrefix()

const props = defineProps<{
  node: ElementNode
  surface: HTMLElement
}>()
const ctx = useEditorContext()
const store = ctx.store()
const { alt } = useMagicKeys()
const svg = ref<SVGSVGElement>()
const selectedAnchor = ref<number>()
const hoveredSegment = shallowRef<PenSegmentHit>()
const drag = shallowRef<{
  anchors: PenAnchor[]
  captureTarget: SVGElement
  control: PenControl
  edit: CanvasElementEdit
  index: number
  node: ElementNode
  origin: Point
  pointerId: number
  pullHandles: boolean
}>()
const pxPerMm = computed(() => store.view.pxPerMm)
const dragCursor = computed(() => {
  if (!drag.value) {
    return undefined
  }
  if (drag.value.pullHandles) {
    return 'cell'
  }
  if (drag.value.control === 'point') {
    return 'move'
  }
  return alt.value ? 'crosshair' : 'grabbing'
})
const penPath = computed(() => readPenPath(props.node.props))
const pageAnchors = computed(() => {
  const path = penPath.value
  const { toPage } = createPenPageTransform(props.node, path)
  return path.anchors.map((anchor) => {
    return {
      incoming: toPage(anchor.incoming),
      outgoing: toPage(anchor.outgoing),
      point: toPage(anchor.point),
    }
  })
})
const pathData = computed(() =>
  penPathData(pageAnchors.value, penPath.value.closed),
)
const commandPrefix = `pen.edit.${props.node.id}`
let releaseCommands: (() => void) | undefined

useKeyboardShortcuts(
  [
    { run: () => execute('cancel'), shortcut: 'Escape' },
    { run: () => execute('finish'), shortcut: 'Enter' },
    { run: () => execute('deleteAnchor'), shortcut: ['Delete', 'Backspace'] },
  ],
  {
    enabled: () => !!drag.value || selectedAnchor.value !== undefined,
    target: svg,
  },
)

function execute(action: string): void {
  void ctx.commands.dispatch(`${commandPrefix}.${action}`)
}

function controlCursor(control: PenControl): string {
  if (dragCursor.value) {
    return dragCursor.value
  }
  if (control === 'point') {
    return alt.value ? 'cell' : 'move'
  }
  return alt.value ? 'crosshair' : 'grab'
}

function pagePoint(event: PointerEvent): Point {
  return clientToGlobal(
    props.surface.getBoundingClientRect(),
    { x: event.clientX, y: event.clientY },
    pxPerMm.value,
  )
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
    if (current.captureTarget.hasPointerCapture(current.pointerId)) {
      current.captureTarget.releasePointerCapture(current.pointerId)
    }
  }
}

function onPointerDown(
  event: PointerEvent,
  index: number,
  control: PenControl,
): void {
  const captureTarget = event.currentTarget
  if (
    event.button !== 0 ||
    !(captureTarget instanceof SVGElement) ||
    store.view.spacePanning ||
    drag.value
  ) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  if (control === 'point') {
    selectedAnchor.value = index
  }
  hoveredSegment.value = undefined
  const edit = beginCanvasElementEdit(store, props.node.id)
  if (!edit) {
    return
  }
  const pullHandles = control === 'point' && event.altKey
  drag.value = {
    anchors: readPenPath(props.node.props).anchors,
    captureTarget,
    control: pullHandles ? 'outgoing' : control,
    edit,
    index,
    node: cloneDeep(props.node),
    origin: penPointFromPage(props.node, pagePoint(event)),
    pointerId: event.pointerId,
    pullHandles,
  }
  svg.value?.focus({ preventScroll: true })
  captureTarget.setPointerCapture(event.pointerId)
}

function findInsertionPoint(event: PointerEvent): PenSegmentHit | undefined {
  const hit = closestPenSegment(
    pageAnchors.value,
    penPath.value.closed,
    pagePoint(event),
  )
  if (hit && hit.t > 0 && hit.t < 1) {
    return hit
  }
  return undefined
}

function onPathPointerMove(event: PointerEvent): void {
  if (!drag.value && !store.view.spacePanning) {
    hoveredSegment.value = findInsertionPoint(event)
  }
}

function onPathPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || store.view.spacePanning || drag.value) {
    return
  }
  const page = store.element.find(props.node.id)?.page
  if (!page) {
    return
  }
  const path = penPath.value
  const anchors = pageAnchors.value
  const canInsert = !(
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey
  )
  const hit = canInsert ? findInsertionPoint(event) : undefined
  event.stopPropagation()
  hoveredSegment.value = undefined
  beginMoveDrag(store, event, props.node.id, page, {
    onClick: () => {
      if (hit && pageAnchors.value === anchors) {
        safelyRun(() => insertAnchor(path.anchors, hit))
      }
    },
  })
}

function insertAnchor(anchors: PenAnchor[], { index, t }: PenSegmentHit): void {
  const edit = beginCanvasElementEdit(store, props.node.id)
  if (!edit) {
    return
  }
  try {
    if (
      edit.update(
        createPenEditPatch(props.node, splitPenSegment(anchors, index, t)),
      )
    ) {
      edit.finish()
      selectedAnchor.value = index + 1
      svg.value?.focus({ preventScroll: true })
    }
  } finally {
    edit.cancel()
  }
}

function deleteAnchor(): void {
  const index = selectedAnchor.value
  const path = readPenPath(props.node.props)
  if (index === undefined || !path.anchors[index] || drag.value) {
    return
  }
  if (path.anchors.length <= (path.closed ? 3 : 2)) {
    store.ui.toast(
      penTrans(path.closed ? 'closedAnchorMinimum' : 'openAnchorMinimum'),
    )
    return
  }
  const edit = beginCanvasElementEdit(store, props.node.id)
  if (!edit) {
    return
  }
  try {
    const anchors = path.anchors.filter(
      (_, anchorIndex) => anchorIndex !== index,
    )
    if (edit.update(createPenEditPatch(props.node, anchors))) {
      edit.finish()
      selectedAnchor.value = undefined
    }
  } finally {
    edit.cancel()
  }
}

function resetAnchor(index: number): void {
  if (drag.value || store.view.spacePanning) {
    return
  }

  const { anchors } = readPenPath(props.node.props)
  const anchor = anchors[index]
  if (!anchor) {
    return
  }
  const reset = resetPenAnchor(anchor)
  if (reset === anchor) {
    return
  }

  const edit = beginCanvasElementEdit(store, props.node.id)
  if (!edit) {
    return
  }
  try {
    anchors[index] = reset
    if (!edit.update(createPenEditPatch(props.node, anchors))) {
      return
    }
    edit.finish()
  } finally {
    edit.cancel()
  }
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
    safelyRun(() => finish(false))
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
      run: () => {
        if (drag.value) {
          finish(false)
        } else {
          selectedAnchor.value = undefined
        }
      },
      get title() {
        return penTrans('cancelEdit')
      },
    },
    {
      id: `${commandPrefix}.deleteAnchor`,
      run: deleteAnchor,
      get title() {
        return penTrans('deleteAnchor')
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
    data-component="pen-edit-surface"
    :data-dragging="Boolean(drag)"
    data-pen-edit-overlay
    :class="[
      bem('pen-edit-surface'),
      { [bem('pen-edit-surface--dragging')]: drag },
    ]"
    :style="{ cursor: dragCursor }"
    width="100%"
    height="100%"
    tabindex="-1"
    :aria-label="penTrans('editHelp')"
    @blur="selectedAnchor = undefined"
    @pointermove="safelyRun(() => onPointerMove($event))"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerCancel"
  >
    <title>{{ penTrans('editHelp') }}</title>
    <g :transform="`scale(${pxPerMm})`">
      <path
        :d="pathData"
        fill="none"
        stroke="var(--color-pen-control)"
        :stroke-width="1 / pxPerMm"
      />
      <path
        data-test-part="pen-path-hit"
        class="touch-none cursor-crosshair [pointer-events:stroke]"
        :d="pathData"
        fill="none"
        stroke="transparent"
        :stroke-width="14 / pxPerMm"
        @pointermove="onPathPointerMove"
        @pointerleave="hoveredSegment = undefined"
        @pointerdown="onPathPointerDown"
      />
      <circle
        v-if="hoveredSegment"
        :cx="hoveredSegment.point.x"
        :cy="hoveredSegment.point.y"
        :r="4 / pxPerMm"
        fill="var(--color-handle)"
        stroke="var(--color-pen-control)"
        :stroke-width="1 / pxPerMm"
        class="pointer-events-none"
      />
      <g v-for="(anchor, index) in pageAnchors" :key="index">
        <line
          :x1="anchor.incoming.x"
          :y1="anchor.incoming.y"
          :x2="anchor.point.x"
          :y2="anchor.point.y"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
        />
        <line
          :x1="anchor.point.x"
          :y1="anchor.point.y"
          :x2="anchor.outgoing.x"
          :y2="anchor.outgoing.y"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
        />
        <circle
          v-for="control in ['incoming', 'outgoing'] as const"
          :key="control"
          data-component="pen-edit-surface__control"
          :data-pen-control="control"
          :data-anchor-index="index"
          :class="bem('pen-edit-surface__control')"
          :style="{ cursor: controlCursor(control) }"
          :cx="anchor[control].x"
          :cy="anchor[control].y"
          :r="4 / pxPerMm"
          fill="var(--color-handle)"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
          @pointerdown="safelyRun(() => onPointerDown($event, index, control))"
        />
        <rect
          v-if="selectedAnchor === index"
          class="pointer-events-none"
          :x="anchor.point.x - 7 / pxPerMm"
          :y="anchor.point.y - 7 / pxPerMm"
          :width="14 / pxPerMm"
          :height="14 / pxPerMm"
          fill="none"
          stroke="var(--color-pen-anchor-selected)"
          :stroke-width="2 / pxPerMm"
        />
        <rect
          data-component="pen-edit-surface__control"
          data-pen-control="point"
          :data-anchor-index="index"
          :data-selected="selectedAnchor === index"
          :class="bem('pen-edit-surface__control')"
          :style="{ cursor: controlCursor('point') }"
          :x="anchor.point.x - 4 / pxPerMm"
          :y="anchor.point.y - 4 / pxPerMm"
          :width="8 / pxPerMm"
          :height="8 / pxPerMm"
          :fill="
            selectedAnchor === index
              ? 'var(--color-pen-anchor-selected)'
              : 'var(--color-pen-control)'
          "
          :stroke="
            selectedAnchor === index
              ? 'var(--color-pen-anchor-selected-border)'
              : 'var(--color-handle)'
          "
          :stroke-width="(selectedAnchor === index ? 2 : 1) / pxPerMm"
          @dblclick.stop.prevent="safelyRun(() => resetAnchor(index))"
          @pointerdown="safelyRun(() => onPointerDown($event, index, 'point'))"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
[data-component='pen-edit-surface'] {
  position: absolute;
  inset: 0;
  z-index: calc(var(--z-index-canvas-selection-handle, 8) + 1);
  overflow: visible;
  outline: none;
  pointer-events: none;
}
[data-component='pen-edit-surface__control'] {
  pointer-events: all;
  touch-action: none;
}
[data-component='pen-edit-surface'][data-dragging='true'] {
  pointer-events: all;
}
</style>
