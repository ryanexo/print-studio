<script setup lang="ts">
import { computed } from 'vue'

import type { Rect } from '../../../core/geometry'
import type { PageNode } from '../../../core/types'

import { useEditorContext } from '../../context/editor-context'

const props = defineProps<{ page: PageNode; pxPerMm: number }>()

const store = useEditorContext().store()

/** 本页的框选矩形：选框属于其他页面时为空 */
const marqueeHere = computed<null | Rect>(() => {
  const marquee = store.view.marquee
  return marquee && marquee.pageId === props.page.id ? marquee.rect : null
})
</script>

<template>
  <div
    v-if="marqueeHere"
    class="pointer-events-none absolute z-canvas-marquee border border-accent bg-accent/10"
    :style="{
      left: `${marqueeHere.x * pxPerMm}px`,
      top: `${marqueeHere.y * pxPerMm}px`,
      width: `${marqueeHere.width * pxPerMm}px`,
      height: `${marqueeHere.height * pxPerMm}px`,
    }"
  ></div>
</template>
