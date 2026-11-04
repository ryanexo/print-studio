<template>
  <!-- 像素坐标画法（不用 viewBox）：水平 / 竖直线的包围盒宽或高为 0，退化 viewBox 会破坏缩放 -->
  <svg
    class="block h-full w-full overflow-visible"
    style="pointer-events: none"
  >
    <!-- 数据线：相对包围盒原点定位 -->
    <line
      :x1="(first.x - props.node.x) * props.pxPerMm"
      :y1="(first.y - props.node.y) * props.pxPerMm"
      :x2="(second.x - props.node.x) * props.pxPerMm"
      :y2="(second.y - props.node.y) * props.pxPerMm"
      :stroke="strokeColor"
      :stroke-width="strokeWidthPx"
      :stroke-dasharray="dashCss"
    />
    <!-- hover / 选中反馈：覆盖一条强调色半透明线 -->
    <line
      v-if="props.hovered || props.selected"
      :x1="(first.x - props.node.x) * props.pxPerMm"
      :y1="(first.y - props.node.y) * props.pxPerMm"
      :x2="(second.x - props.node.x) * props.pxPerMm"
      :y2="(second.y - props.node.y) * props.pxPerMm"
      stroke="var(--color-accent)"
      :stroke-width="Math.max(strokeWidthPx, 1.5)"
      stroke-opacity="0.55"
    />
    <!-- 透明加粗描边作为命中区：线本体按描边精确命中，包围盒空白处点击穿透 -->
    <line
      :x1="(first.x - props.node.x) * props.pxPerMm"
      :y1="(first.y - props.node.y) * props.pxPerMm"
      :x2="(second.x - props.node.x) * props.pxPerMm"
      :y2="(second.y - props.node.y) * props.pxPerMm"
      stroke="transparent"
      :stroke-width="hitWidthPx"
      style="pointer-events: stroke; cursor: move"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import type { Point } from '@/core/geometry'
import type { ElementNode } from '@/core/types'

import { dashArrayFor } from '@/core/render/dash'

const props = defineProps<{
  /** 交互反馈（element-renderer 注入）：鼠标悬停 / 已选中 */
  hovered?: boolean
  node: ElementNode
  pxPerMm: number
  selected?: boolean
}>()

const strokeWidth = computed(() =>
  Math.max(0.1, Number(props.node.props.strokeWidth) || 0.3),
)
const strokeWidthPx = computed(() => strokeWidth.value * props.pxPerMm)
const strokeColor = computed(() => String(props.node.props.color ?? '#333333'))
const dashCss = computed(() => {
  const pattern = dashArrayFor(props.node.props.dash)
  return pattern.length === 0
    ? undefined
    : pattern.map((v) => `${v * props.pxPerMm}`).join(' ')
})

/** 命中区宽度：约 6 CSS px，且不小于线宽（细线也可轻松点中） */
const hitWidthPx = computed(() => Math.max(strokeWidthPx.value, 6))

const points = computed<Point[]>(() => props.node.points ?? [])
const first = computed<Point>(
  () =>
    points.value[0] ?? {
      x: props.node.x,
      y: props.node.y + props.node.height / 2,
    },
)
const second = computed<Point>(
  () =>
    points.value[1] ?? {
      x: props.node.x + props.node.width,
      y: props.node.y + props.node.height / 2,
    },
)
</script>
