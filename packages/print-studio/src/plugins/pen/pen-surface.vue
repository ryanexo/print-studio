<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { Point } from '@/core/geometry'
import type { PluginContext } from '@/designer/plugins/plugin-context'
import type { PenAnchor } from '@/elements/pen/geometry'

import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import {
  PEN_ELEMENT_TYPE,
  PEN_TOOL_ID,
} from '@/elements/definitions/pen-element'
import {
  createAnchor,
  createPenPatch,
  penPathData,
  penStrokeWidth,
} from '@/elements/pen/geometry'

import { penTrans } from './locale'

const props = defineProps<{
  context: PluginContext
  pageId: string
  surface: HTMLElement
}>()
const svg = ref<SVGSVGElement>()
const anchors = ref<PenAnchor[]>([])
const cursor = ref<Point>()
const dragging = ref<number>()
const pointerId = ref<number>()
const closeCandidate = ref(false)
const pxPerMm = computed(() => props.context.canvas.pxPerMm)
const panning = computed(() => props.context.canvas.panning)
const toolProps = computed(() => {
  return props.context.canvas.getToolProps(PEN_ELEMENT_TYPE)
})
const path = computed(() => {
  const preview = [...anchors.value]
  if (cursor.value && dragging.value === undefined && !closeCandidate.value) {
    preview.push(createAnchor(cursor.value))
  }
  return penPathData(preview, closeCandidate.value)
})
const commandPrefix = `pen.${props.pageId}`
let releaseCommands: (() => void) | undefined

useKeyboardShortcuts(
  [
    { run: () => execute('finish'), shortcut: 'Enter' },
    { run: () => execute('cancel'), shortcut: 'Escape' },
    {
      run: () => execute('removeAnchor'),
      shortcut: ['Backspace', 'Delete', 'Ctrl+z'],
    },
  ],
  { enabled: () => anchors.value.length > 0, target: svg },
)

function execute(action: string): void {
  void props.context.commands.execute(`${commandPrefix}.${action}`)
}

function pointFromEvent(event: PointerEvent): Point {
  const rect = props.surface.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / pxPerMm.value,
    y: (event.clientY - rect.top) / pxPerMm.value,
  }
}

function isNearFirst(point: Point): boolean {
  const first = anchors.value[0]?.point
  return (
    anchors.value.length >= 3 &&
    !!first &&
    Math.hypot(point.x - first.x, point.y - first.y) * pxPerMm.value <= 8
  )
}

function releasePointer(): void {
  if (
    pointerId.value !== undefined &&
    svg.value?.hasPointerCapture(pointerId.value)
  ) {
    svg.value.releasePointerCapture(pointerId.value)
  }
  pointerId.value = undefined
  dragging.value = undefined
}

function cancel(): void {
  releasePointer()
  anchors.value = []
  cursor.value = undefined
  closeCandidate.value = false
}

function finish(closed = false): void {
  if (anchors.value.length < 2) {
    cancel()
    return
  }
  props.context.canvas.add(
    PEN_ELEMENT_TYPE,
    createPenPatch(anchors.value, closed, toolProps.value),
    props.pageId,
  )
  cancel()
}

function removeAnchor(): void {
  releasePointer()
  anchors.value.pop()
  closeCandidate.value = false
  if (anchors.value.length === 0) {
    cancel()
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || panning.value) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  svg.value?.focus({ preventScroll: true })
  props.context.canvas.activate(props.pageId)
  const point = pointFromEvent(event)
  if (isNearFirst(point)) {
    finish(true)
    return
  }
  const previous = anchors.value.at(-1)?.point
  if (
    previous &&
    Math.hypot(point.x - previous.x, point.y - previous.y) * pxPerMm.value < 2
  ) {
    return
  }
  anchors.value.push(createAnchor(point))
  dragging.value = anchors.value.length - 1
  pointerId.value = event.pointerId
  svg.value?.setPointerCapture(event.pointerId)
  cursor.value = undefined
}

function onPointerMove(event: PointerEvent): void {
  if (panning.value) {
    return
  }
  const point = pointFromEvent(event)
  if (dragging.value !== undefined) {
    if (event.pointerId !== pointerId.value) {
      return
    }
    const anchor = anchors.value[dragging.value]
    const distance =
      Math.hypot(point.x - anchor.point.x, point.y - anchor.point.y) *
      pxPerMm.value
    if (distance >= 3) {
      anchor.outgoing = point
      anchor.incoming = {
        x: 2 * anchor.point.x - point.x,
        y: 2 * anchor.point.y - point.y,
      }
    }
    return
  }
  cursor.value = point
  closeCandidate.value = isNearFirst(point)
}

function onPointerUp(event: PointerEvent): void {
  if (event.pointerId === pointerId.value) {
    releasePointer()
  }
}

function onPointerLeave(): void {
  if (dragging.value === undefined) {
    cursor.value = undefined
    closeCandidate.value = false
  }
}

function captureError(error: unknown): void {
  void props.context.errors.capture(error, { source: 'plugin.pen' })
}

function safelyRun(action: () => void): void {
  try {
    action()
  } catch (error) {
    cancel()
    captureError(error)
  }
}

watch(
  () => props.context.canvas.activeTool,
  (tool) => {
    if (tool !== PEN_TOOL_ID) {
      cancel()
    }
  },
)

onMounted(() => {
  releaseCommands = props.context.commands.registerScoped([
    {
      id: `${commandPrefix}.finish`,
      run: () => finish(),
      get title() {
        return penTrans('finish')
      },
    },
    {
      id: `${commandPrefix}.cancel`,
      run: () => cancel(),
      get title() {
        return penTrans('cancel')
      },
    },
    {
      id: `${commandPrefix}.removeAnchor`,
      run: () => removeAnchor(),
      get title() {
        return penTrans('removeAnchor')
      },
    },
  ])
})
onBeforeUnmount(() => {
  cancel()
  releaseCommands?.()
})
</script>

<template>
  <svg
    ref="svg"
    data-pen-overlay
    class="pen-surface"
    :class="{
      'pen-surface--panning': panning,
      'pen-surface--closing': closeCandidate,
    }"
    width="100%"
    height="100%"
    tabindex="-1"
    :aria-label="penTrans('help')"
    @pointerdown="safelyRun(() => onPointerDown($event))"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="cancel"
    @lostpointercapture="onPointerUp"
    @pointerleave="onPointerLeave"
    @dblclick.stop.prevent="execute('finish')"
    @contextmenu.stop.prevent="execute('cancel')"
  >
    <title>{{ penTrans('help') }}</title>
    <g :transform="`scale(${pxPerMm})`" pointer-events="none">
      <path
        :d="path"
        fill="none"
        :stroke="String(toolProps.stroke ?? '#333333')"
        :stroke-width="penStrokeWidth(toolProps)"
      />
      <g v-for="(anchor, index) in anchors" :key="index">
        <line
          :x1="anchor.incoming.x"
          :y1="anchor.incoming.y"
          :x2="anchor.outgoing.x"
          :y2="anchor.outgoing.y"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
        />
        <circle
          :cx="anchor.incoming.x"
          :cy="anchor.incoming.y"
          :r="2 / pxPerMm"
          fill="var(--color-pen-control)"
        />
        <circle
          :cx="anchor.outgoing.x"
          :cy="anchor.outgoing.y"
          :r="2 / pxPerMm"
          fill="var(--color-pen-control)"
        />
        <rect
          :x="anchor.point.x - 3 / pxPerMm"
          :y="anchor.point.y - 3 / pxPerMm"
          :width="6 / pxPerMm"
          :height="6 / pxPerMm"
          fill="var(--color-handle)"
          stroke="var(--color-pen-control)"
          :stroke-width="1 / pxPerMm"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.pen-surface {
  position: absolute;
  inset: 0;
  z-index: var(--z-index-canvas-selection-handle, 100);
  overflow: hidden;
  outline: none;
  cursor: crosshair;
  touch-action: none;
}
.pen-surface--panning {
  pointer-events: none;
}
.pen-surface--closing {
  cursor: cell;
}
</style>
