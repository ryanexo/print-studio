<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import type { TextProps } from '../../../elements/shared/text-style'

import { buildTextStyle } from '../../../elements/shared/text-style'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const text = computed(() => {
  const value = props.node.props.text
  return typeof value === 'string' ? value : ''
})

const styleObject = computed(() => {
  return buildTextStyle(props.node.props as unknown as TextProps, props.pxPerMm)
})
</script>

<template>
  <div :style="styleObject">{{ text }}</div>
</template>
