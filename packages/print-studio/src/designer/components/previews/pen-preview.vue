<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import { useClassPrefix } from '../../../composables/use-class-prefix'
import {
  penPathData,
  penStrokeWidth,
  readPenPath,
} from '../../../elements/pen/geometry'

const bem = useClassPrefix()
const props = defineProps<{ node: ElementNode; pxPerMm: number }>()
const path = computed(() => readPenPath(props.node.props))
const data = computed(() => penPathData(path.value.anchors, path.value.closed))
</script>

<template>
  <svg
    data-test-part="pen-preview"
    width="100%"
    height="100%"
    :viewBox="`0 0 ${path.viewWidth} ${path.viewHeight}`"
    preserveAspectRatio="none"
    class="overflow-visible"
    :class="bem('pen-preview')"
  >
    <path
      :d="data"
      :fill="path.closed ? String(node.props.fill ?? 'none') : 'none'"
      :stroke="String(node.props.stroke ?? '#333333')"
      :stroke-width="penStrokeWidth(node.props)"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
