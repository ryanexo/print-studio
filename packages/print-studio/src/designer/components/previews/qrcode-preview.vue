<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue'

import type { ElementNode } from '../../../core/types'

import { DEFAULT_QR_MARGIN, renderQrCanvas } from '../../../core/render/qrcode'
import { trans } from '../../../locales/runtime'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const valid = ref(true)
const sizePx = computed(() => {
  return Math.max(
    8,
    Math.min(props.node.width, props.node.height) * props.pxPerMm,
  )
})
const bgColor = computed(() => {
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
      margin: Number(props.node.props.margin ?? DEFAULT_QR_MARGIN),
      value: String(props.node.props.value ?? ''),
      version: Number(props.node.props.version ?? 0) || undefined,
    },
    sizePx.value,
  )
  if (rendered) {
    valid.value = true
    canvas.width = rendered.width
    canvas.height = rendered.height
    const ctx = canvas.getContext('2d')
    ctx?.drawImage(rendered, 0, 0)
  } else {
    valid.value = false
    canvas.width = 0
    canvas.height = 0
  }
}
watchEffect(() => {
  void props.node.props.value
  void props.node.props.level
  void props.node.props.color
  void props.node.props.background
  void props.node.props.margin
  void props.node.props.version
  void sizePx.value
  render()
})

onMounted(render)
</script>

<template>
  <div
    class="relative flex h-full w-full items-center justify-center overflow-hidden"
    :style="{
      background: bgColor,
    }"
  >
    <canvas
      ref="canvasRef"
      :style="{ width: `${sizePx}px`, height: `${sizePx}px` }"
    ></canvas>
    <span v-if="!valid" class="text-compact text-danger">
      {{ trans('elements.qrcodeElement.invalidContent') }}
    </span>
    <img
      v-if="valid && props.node.props.logo"
      :src="String(props.node.props.logo)"
      class="pointer-events-none absolute object-contain"
      :style="{
        background: bgColor,
        width: `${Math.max(10, Math.min(30, Number(props.node.props.logoSize ?? 20)))}%`,
        height: `${Math.max(10, Math.min(30, Number(props.node.props.logoSize ?? 20)))}%`,
      }"
    />
    <div
      class="pointer-events-none absolute inset-0"
      :style="{
        border: `${Number(props.node.props.borderWidth ?? 0) * pxPerMm}px solid ${String(props.node.props.borderColor ?? 'transparent')}`,
      }"
    ></div>
  </div>
</template>
