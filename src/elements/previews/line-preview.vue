<script setup lang="ts">
import type { CSSProperties } from 'vue'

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

const strokeWidth = computed(function () {
  return Math.max(0.1, Number(props.node.props.strokeWidth) || 0.3)
})
const strokeWidthPx = computed(function () {
  return strokeWidth.value * props.pxPerMm
})
const strokeColor = computed(function () {
  return String(props.node.props.color ?? '#333333')
})
const dashCss = computed(function () {
  const pattern = dashArrayFor(props.node.props.dash)
  return pattern.length === 0
    ? undefined
    : pattern
        .map(function (v) {
          return `${v * props.pxPerMm}`
        })
        .join(' ')
})

/** 命中区宽度：约 6 CSS px，且不小于线宽（细线也可轻松点中） */
const hitWidthPx = computed(function () {
  return Math.max(strokeWidthPx.value, 6)
})

/**
 * svg 视口向四周扩出的边距：完整容纳描边与命中区的一半再加余量，
 * 保证包围盒宽或高为 0 时视口仍有非零尺寸（0 尺寸 svg 不绘制溢出内容）。
 */
const viewportPadPx = computed(function () {
  return Math.max(hitWidthPx.value, strokeWidthPx.value) / 2 + 1
})

const svgStyle = computed<CSSProperties>(function () {
  const pad = viewportPadPx.value
  const width = props.node.width * props.pxPerMm + pad * 2
  const height = props.node.height * props.pxPerMm + pad * 2
  return {
    height: `${height}px`,
    left: `${-pad}px`,
    position: 'absolute',
    top: `${-pad}px`,
    width: `${width}px`,
  }
})

/** 包围盒相对坐标 → svg 视口坐标（视口已扩出 pad） */
function linePoint(point: Point): { x: number; y: number } {
  const pad = viewportPadPx.value
  return {
    x: (point.x - props.node.x) * props.pxPerMm + pad,
    y: (point.y - props.node.y) * props.pxPerMm + pad,
  }
}

const points = computed<Point[]>(function () {
  return props.node.points ?? []
})
const first = computed<Point>(function () {
  return (
    points.value[0] ?? {
      x: props.node.x,
      y: props.node.y + props.node.height / 2,
    }
  )
})
const second = computed<Point>(function () {
  return (
    points.value[1] ?? {
      x: props.node.x + props.node.width,
      y: props.node.y + props.node.height / 2,
    }
  )
})
</script>

<template>
  <!--
    像素坐标画法（不用 viewBox）：水平 / 竖直线的包围盒宽或高为 0，退化 viewBox 会破坏缩放。
    svg 视口必须显式为非零尺寸：宽或高为 0 的 svg 浏览器不绘制任何溢出内容（即使 overflow:visible），
    因此视口向四周扩出 pad，让线宽描边与命中区完整落在视口内，坐标同步偏移 pad。
  -->
  <svg
    class="block overflow-visible"
    style="pointer-events: none"
    :style="svgStyle"
  >
    <!-- 数据线：相对包围盒原点定位（含 pad 偏移） -->
    <line
      :x1="linePoint(first).x"
      :y1="linePoint(first).y"
      :x2="linePoint(second).x"
      :y2="linePoint(second).y"
      :stroke="strokeColor"
      :stroke-width="strokeWidthPx"
      :stroke-dasharray="dashCss"
    />
    <!-- hover / 选中反馈：覆盖一条强调色半透明线 -->
    <line
      v-if="props.hovered || props.selected"
      :x1="linePoint(first).x"
      :y1="linePoint(first).y"
      :x2="linePoint(second).x"
      :y2="linePoint(second).y"
      stroke="var(--color-accent)"
      :stroke-width="Math.max(strokeWidthPx, 1.5)"
      stroke-opacity="0.55"
    />
    <!-- 透明加粗描边作为命中区：线本体按描边精确命中，包围盒空白处点击穿透 -->
    <line
      :x1="linePoint(first).x"
      :y1="linePoint(first).y"
      :x2="linePoint(second).x"
      :y2="linePoint(second).y"
      stroke="transparent"
      :stroke-width="hitWidthPx"
      style="pointer-events: stroke; cursor: move"
    />
  </svg>
</template>
