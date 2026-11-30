<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'
import type { RectStyleProps } from '../../../elements/shared/rect-style'

import { rectStyle } from '../../../elements/shared/rect-style'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const style = computed(() => {
  const shape = props.node.props as unknown as RectStyleProps
  return rectStyle(shape, props.pxPerMm, 'px')
})
</script>

<template>
  <div :style="style"></div>
</template>
