<template>
  <svg
    class="block h-full w-full overflow-visible"
    :viewBox="`0 0 ${props.node.width} ${props.node.height}`"
    preserveAspectRatio="none"
  >
    <line
      :x1="0"
      :y1="props.node.height / 2"
      :x2="props.node.width"
      :y2="props.node.height / 2"
      :stroke="strokeColor"
      :stroke-width="strokeWidth"
      :stroke-dasharray="dashCss"
    />
  </svg>
</template>

<script setup lang="ts">
import type { ElementNode } from '@/core/types'
import { dashArrayFor } from '@/core/render/dash'
import { computed } from 'vue'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const strokeWidth = computed(() => Math.max(0.1, Number(props.node.props.strokeWidth) || 0.3))
const strokeColor = computed(() => String(props.node.props.color ?? '#333333'))
const dashCss = computed(() => {
  const pattern = dashArrayFor(props.node.props.dash)
  return pattern.length === 0 ? undefined : pattern.map(v => `${v}mm`).join(' ')
})
</script>
