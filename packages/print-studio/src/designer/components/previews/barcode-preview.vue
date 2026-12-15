<script setup lang="ts">
import { useDevicePixelRatio } from '@vueuse/core'
import { computed } from 'vue'

import type { ElementNode } from '../../../core/types'

import { renderBarcodeSvg } from '../../../core/render/barcode'
import { prepareBarcode } from '../../../elements/shared/media-appearance'
import { trans } from '../../../locales/runtime'

const props = defineProps<{ node: ElementNode; pxPerMm: number }>()

const { pixelRatio } = useDevicePixelRatio()
const barcode = computed(() => prepareBarcode(props.node.props, props.node))

/** 仅在轴对齐的画布上按设备像素投影窄条，物理布局与输出保持一致。 */
const svg = computed(() => {
  const { layout, options } = barcode.value
  if (!layout) {
    return ''
  }
  const density =
    props.node.rotation % 90 === 0 ? props.pxPerMm * pixelRatio.value : 0
  return renderBarcodeSvg(layout, options, density)
})
</script>

<template>
  <!-- SVG 由条形码渲染器生成，码值与颜色属性已转义。 -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div v-if="svg" class="h-full w-full" v-html="svg"></div>
  <div
    v-else
    class="flex h-full w-full items-center justify-center overflow-hidden border border-dashed border-danger text-danger"
  >
    {{ trans('elements.barcodePreview.invalidBarcode') }}
  </div>
</template>
