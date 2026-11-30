<script setup lang="ts">
import type { CSSProperties } from 'vue'

import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import {
  lineBorderStyle,
  lineGeometryStyle,
} from '../../../elements/shared/line-style'

const props = defineProps<{
  hovered?: boolean
  node: ElementNode
  pxPerMm: number
  selected?: boolean
}>()

const strokeWidthPx = computed(() => {
  return (
    Math.max(0.1, Number(props.node.props.strokeWidth) || 0.3) * props.pxPerMm
  )
})
const geometry = computed(() => {
  return lineGeometryStyle(props.node, props.pxPerMm, 'px')
})
const border = computed(() => {
  return lineBorderStyle(
    String(props.node.props.color ?? '#333333'),
    props.node.props.dash,
    strokeWidthPx.value,
    'px',
  )
})
const highlight = computed<CSSProperties>(() => {
  return {
    ...lineBorderStyle(
      'var(--color-accent)',
      'solid',
      Math.max(strokeWidthPx.value, 1.5),
      'px',
    ),
    opacity: '0.55',
    pointerEvents: 'none',
  }
})
const hitArea = computed<CSSProperties>(() => {
  const height = Math.max(strokeWidthPx.value, 6)
  return {
    cursor: 'move',
    height: `${height}px`,
    left: '0',
    pointerEvents: 'auto',
    position: 'absolute',
    top: `${-height / 2}px`,
    width: '100%',
  }
})
</script>

<template>
  <div :style="geometry">
    <div :style="border"></div>
    <div v-if="hovered || selected" :style="highlight"></div>
    <div :style="hitArea"></div>
  </div>
</template>
