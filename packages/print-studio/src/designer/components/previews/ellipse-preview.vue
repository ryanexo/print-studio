<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { ShapeProps } from '../../../elements/shared/shape-props'

import { rectStyle } from '../../../elements/shared/rect-style'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const style = computed(() => {
  const shape = props.node.props as unknown as ShapeProps
  return { ...rectStyle(shape, props.pxPerMm, 'px'), borderRadius: '50%' }
})
</script>

<template>
  <div :style="style"></div>
</template>
