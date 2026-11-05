<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'

import type { BarcodeOptions } from '@/core/render/barcode'
import type { ElementNode } from '@/core/types'

import { renderBarcodeCanvas } from '@/core/render/barcode'
import { trans } from '@/locales/runtime'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const invalid = ref(false)

const widthPx = computed(function () {
  return Math.max(8, props.node.width * props.pxPerMm)
})
const heightPx = computed(function () {
  return Math.max(8, props.node.height * props.pxPerMm)
})

const options = computed<BarcodeOptions>(function () {
  return {
    background: String(props.node.props.background ?? 'transparent'),
    displayValue: props.node.props.displayValue !== false,
    fontSize: Number(props.node.props.fontSize ?? 9),
    format: String(props.node.props.format ?? 'CODE128'),
    lineColor: String(props.node.props.color ?? '#111111'),
    margin: Number(props.node.props.margin ?? 0.5),
  }
})

const background = computed(function () {
  const value = options.value.background
  return !value || value === 'transparent' ? 'transparent' : value
})

function render() {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  const scale = Math.max(2, Math.round((window.devicePixelRatio || 1) * 1.5))
  const rendered = renderBarcodeCanvas(
    String(props.node.props.value ?? ''),
    options.value,
    widthPx.value,
    heightPx.value,
    scale,
  )
  if (rendered) {
    invalid.value = false
    canvas.width = rendered.width
    canvas.height = rendered.height
    const ctx = canvas.getContext('2d')
    ctx?.drawImage(rendered, 0, 0)
  } else {
    invalid.value = true
  }
}

onMounted(render)
watchEffect(function () {
  void props.node.props.value
  void options.value
  void widthPx.value
  void heightPx.value
  render()
})
</script>

<template>
  <div
    class="relative flex h-full w-full items-center justify-center overflow-hidden"
    :style="{ background: background }"
  >
    <canvas
      ref="canvasRef"
      class="max-h-full max-w-full"
      :style="{ width: `${widthPx}px`, height: `${heightPx}px` }"
    ></canvas>
    <div
      v-if="invalid"
      class="absolute inset-0 flex items-center justify-center border border-dashed border-danger text-danger"
    >
      {{ trans('elements.barcodePreview.invalidBarcode') }}
    </div>
  </div>
</template>
