<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode, PageNode } from '../../../core/types'
import type { TableProps } from '../../../elements/table/table-style'

import { PX_PER_MM } from '../../../core/units'
import { renderTableLayoutHtml } from '../../../elements/table/table-html'
import {
  buildTableGrid,
  buildTableLayout,
} from '../../../elements/table/table-layout'
import {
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

const dynamic = computed(() => Boolean(props.node.bindings?.rows))
const previewStyle = computed(() => {
  if (dynamic.value) {
    return undefined
  }
  return {
    height: `${props.node.height * PX_PER_MM}px`,
    transform: `scale(${props.pxPerMm / PX_PER_MM})`,
    transformOrigin: 'top left',
    width: `${props.node.width * PX_PER_MM}px`,
  }
})

/** 静态表格展示模板行，动态表格展示空白结构；两者共用表格布局与 HTML 渲染。 */
const html = computed(() => {
  const tableProps = normalizeTableProps(
    props.node.props,
  ) as unknown as TableProps
  const { height, width, y } = props.node
  const options = { elementHeightMm: height, elementWidthMm: width }
  if (!dynamic.value) {
    return renderTableLayoutHtml(
      tableProps,
      options,
      tableProps.columns.some((column) => column.display)
        ? buildTableLayout(tableProps, options)
        : buildTableGrid(tableProps, options),
    )
  }

  const preview: TableProps = { ...tableProps, heightMode: 'auto' }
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
    静态内容和低缩放下的表格边框都可能超出定界框；画布在此裁剪，
    定界框与打印 / PDF 布局各自保持独立。
  -->
  <div class="absolute inset-0 overflow-hidden">
    <!-- html 由表格渲染器生成：文本经 escapeHtml 转义，样式经 styleToString 序列化 -->
    <!-- eslint-disable-next-line vue/no-v-html -->
    <div class="h-full" :style="previewStyle" v-html="html"></div>
  </div>
</template>
