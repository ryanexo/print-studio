<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import type { TableProps } from '../../../elements/table/table-style'

import { renderTableHtml } from '../../../elements/table/table-render'
import { normalizeTableProps } from '../../../elements/table/table-style'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

/**
 * 画布预览与打印 HTML 共用 renderTableHtml 输出（所见即所得）：
 * 边框模型、合并单元格、汇总行、三级样式继承只实现一份。
 */
const html = computed(() => {
  const tableProps = normalizeTableProps(
    props.node.props,
  ) as unknown as TableProps
  return renderTableHtml(
    {
      ...tableProps,
      rows:
        tableProps.rows.length > 0
          ? tableProps.rows.slice(0, 1)
          : [tableProps.columns.map(() => '')],
    },
    {
      elementHeightMm: props.node.height,
      elementWidthMm: props.node.width,
    },
    props.pxPerMm,
  )
})
</script>

<template>
  <!--
    裁剪容器：浏览器表格布局中边框每条至少占 1 CSS px，缩放越小 1px 折合的 mm
    越大，行的渲染最小高会随缩放略微超过元素高度。裁剪保证画布上表格在视觉上
    永不溢出定界框；打印 / PDF 输出按物理 mm 计算，不受此影响。
  -->
  <!-- html 由 renderTableHtml 生成：文本全部经 escapeHtml 转义，样式经 styleToString 序列化 -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div class="absolute inset-0 overflow-hidden" v-html="html"></div>
</template>
