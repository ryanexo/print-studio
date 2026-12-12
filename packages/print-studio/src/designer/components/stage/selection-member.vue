<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode, PageNode } from '../../../core/types'

import { isPointNode } from '../../../core/geometry'
import { getElementSelectionBox } from '../../../core/layout-bounds'
import { useElementRegistryQuery } from '../../context/use-element-definition'
import { nodeBoxStyle } from './node-style'

/**
 * 多选成员高亮：点驱动元素画线高亮，其余画细边框。
 * 按节点隔离渲染，成员几何和关键对象标记变化时仍保持响应。
 */
const props = defineProps<{
  isKey: boolean
  node: ElementNode
  page: PageNode
  pxPerMm: number
}>()
const selectionBox = useElementRegistryQuery((elements) => {
  return getElementSelectionBox(props.node, elements)
})

/** 高亮线 SVG：铺满整个页面 surface，线按页面像素坐标绘制（避免退化包围盒的 viewBox 问题） */
const pointSvgStyle = computed<Record<string, string>>(() => {
  return {
    height: `${props.page.height * props.pxPerMm}px`,
    left: '0px',
    top: '0px',
    width: `${props.page.width * props.pxPerMm}px`,
  }
})

function boxStyle(node: ElementNode): Record<string, string> {
  return nodeBoxStyle(
    { ...selectionBox.value, rotation: node.rotation },
    props.pxPerMm,
  )
}
</script>

<template>
  <svg
    v-if="isPointNode(node) && node.points"
    class="pointer-events-none absolute z-canvas-selection-member overflow-visible"
    :style="pointSvgStyle"
  >
    <line
      :x1="node.points![0].x * pxPerMm"
      :y1="node.points![0].y * pxPerMm"
      :x2="node.points![1].x * pxPerMm"
      :y2="node.points![1].y * pxPerMm"
      stroke="var(--color-accent)"
      :stroke-opacity="isKey ? 1 : 0.5"
      :stroke-width="isKey ? 2 : 1.5"
    />
  </svg>
  <div
    v-else
    class="pointer-events-none absolute z-canvas-selection-member"
    :class="isKey ? 'border-2 border-accent' : 'border border-accent/50'"
    :style="boxStyle(node)"
  ></div>
</template>
