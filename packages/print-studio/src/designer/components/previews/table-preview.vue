<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode, PageNode } from '../../../core/types'
import type { TableProps } from '../../../elements/table/table-style'

import { renderTableLayoutHtml } from '../../../elements/table/table-html'
import { buildTableLayout } from '../../../elements/table/table-layout'
import {
  createTablePreviewProps,
  getTableRemainingPageHeight,
  measureTablePreview,
  resolveTablePreviewCapacity,
  tableShowsCapacity,
} from '../../../elements/table/table-preview'
import { normalizeTableProps } from '../../../elements/table/table-style'

const props = defineProps<{
  node: ElementNode
  page: PageNode
  pxPerMm: number
}>()

/**
 * 画布使用独立静态预览属性，共用 HTML 样式输出：
 * 边框模型、合并单元格、汇总行、三级样式继承只实现一份。
 */
const html = computed(() => {
  const tableProps = normalizeTableProps(
    props.node.props,
  ) as unknown as TableProps
  const preview = createTablePreviewProps(tableProps)
  const { height, width, y } = props.node
  const options = { elementHeightMm: height, elementWidthMm: width }
  const showsCapacity = tableShowsCapacity(tableProps)

  if (showsCapacity) {
    const availableHeightMm = Math.min(
      height,
      getTableRemainingPageHeight(props.page, y),
    )
    const capacity = resolveTablePreviewCapacity(
      measureTablePreview(preview, width),
      availableHeightMm,
      tableProps.pagination.rowsPerPage,
    )
    preview.rows = Array.from({ length: capacity }, () => {
      return preview.columns.map(() => '')
    })
  }

  const layout = buildTableLayout(preview, options)
  return renderTableLayoutHtml(
    preview,
    options,
    layout,
    props.pxPerMm,
    showsCapacity ? 1 : undefined,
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
