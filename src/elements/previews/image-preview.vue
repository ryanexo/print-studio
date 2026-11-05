<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { ElementNode } from '@/core/types'

import { trans } from '@/locales/runtime'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const loadError = ref(false)
const src = computed(function () {
  return typeof props.node.props.src === 'string' ? props.node.props.src : ''
})
const fit = computed(function () {
  return typeof props.node.props.fit === 'string'
    ? props.node.props.fit
    : 'contain'
})
const imgStyle = computed(function () {
  return {
    objectFit: fit.value as 'contain' | 'cover' | 'fill',
  }
})

watch(src, function () {
  loadError.value = false
})
</script>

<template>
  <div class="relative h-full w-full">
    <img
      v-if="src && !loadError"
      :src="src"
      class="block h-full w-full"
      :style="imgStyle"
      draggable="false"
      @error="loadError = true"
      @load="loadError = false"
    />
    <div
      v-else
      class="flex h-full w-full items-center justify-center border border-dashed border-edge-2 bg-panel-2 text-center text-ink-dim"
    >
      <span class="px-1 leading-tight">
        {{
          src
            ? trans('elements.imagePreview.loadFailed')
            : trans('elements.imagePreview.missingSourceHint')
        }}
      </span>
    </div>
  </div>
</template>
