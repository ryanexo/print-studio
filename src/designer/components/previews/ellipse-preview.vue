<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import { isNoColor } from '@/core/render/color'
import { dashArrayFor } from '@/core/render/dash'

import type { ShapeProps } from '../../../elements/shared/shape-props'

import {
  insetForStroke,
  strokeDashCss,
} from '../../../elements/shared/shape-props'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const shape = computed(() => {
  return props.node.props as unknown as ShapeProps
})
const inset = computed(() => {
  return insetForStroke(shape.value)
})
const fillColor = computed(() => {
  return isNoColor(shape.value.fill) ? 'none' : shape.value.fill
})
const strokeColor = computed(() => {
  return isNoColor(shape.value.stroke) ? 'none' : shape.value.stroke
})
const strokeWidth = computed(() => {
  return strokeColor.value === 'none' ? 0 : (shape.value.strokeWidth ?? 0)
})
const dashCss = computed(() => {
  const pattern = dashArrayFor(shape.value.dash)
  return pattern.length === 0 ? undefined : strokeDashCss(shape.value)
})
</script>

<template>
  <svg
    class="block h-full w-full"
    :viewBox="`0 0 ${props.node.width} ${props.node.height}`"
    preserveAspectRatio="none"
  >
    <ellipse
      :cx="props.node.width / 2"
      :cy="props.node.height / 2"
      :rx="Math.max(0, props.node.width / 2 - inset)"
      :ry="Math.max(0, props.node.height / 2 - inset)"
      :fill="fillColor"
      :stroke="strokeColor"
      :stroke-width="strokeWidth"
      :stroke-dasharray="dashCss"
    />
  </svg>
</template>
