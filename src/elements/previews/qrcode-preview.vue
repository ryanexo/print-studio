<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'

import type { ElementNode } from '@/core/types'

import { renderQrCanvas } from '@/core/render/qrcode'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const sizePx = computed(function () {
  return Math.max(
    8,
    Math.min(props.node.width, props.node.height) * props.pxPerMm,
  )
})
const bgColor = computed(function () {
  return String(props.node.props.background ?? 'transparent') || 'transparent'
})

function render() {
  const canvas = canvasRef.value
  if (!canvas) {
    return
  }
  const rendered = renderQrCanvas(
    {
      background: String(props.node.props.background ?? '#ffffff'),
      color: String(props.node.props.color ?? '#111111'),
      level: (props.node.props.level as 'H' | 'L' | 'M' | 'Q') ?? 'M',
      margin: Number(props.node.props.margin ?? 1),
      value: String(props.node.props.value ?? ''),
    },
    sizePx.value,
  )
  if (rendered) {
    canvas.width = rendered.width
    canvas.height = rendered.height
    const ctx = canvas.getContext('2d')
    ctx?.drawImage(rendered, 0, 0)
  }
}

onMounted(render)
watchEffect(function () {
  void props.node.props.value
  void props.node.props.level
  void props.node.props.color
  void props.node.props.background
  void props.node.props.margin
  void sizePx.value
  render()
})
</script>

<template>
  <div
    class="flex h-full w-full items-center justify-center overflow-hidden"
    :style="{ background: bgColor }"
  >
    <canvas
      ref="canvasRef"
      :style="{ width: `${sizePx}px`, height: `${sizePx}px` }"
    ></canvas>
  </div>
</template>
