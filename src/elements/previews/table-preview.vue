<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import type { TableColumn, TableProps } from '../shared/table-style'

import { buildTableStyles } from '../shared/table-style'

const props = defineProps<{
  node: ElementNode
  pxPerMm: number
}>()

const tableProps = computed(function () {
  return props.node.props as unknown as TableProps
})
const styles = computed(function () {
  return buildTableStyles(tableProps.value, props.pxPerMm)
})
const columns = computed(function () {
  return Array.isArray(tableProps.value.columns) ? tableProps.value.columns : []
})
const rows = computed(function () {
  return Array.isArray(tableProps.value.rows) ? tableProps.value.rows : []
})
const headerVisible = computed(function () {
  return tableProps.value.headerVisible !== false
})

const totalWeight = computed(function () {
  return (
    columns.value.reduce(function (sum, column) {
      return sum + (column.width > 0 ? column.width : 1)
    }, 0) || 1
  )
})

function columnPercent(column: TableColumn): number {
  return ((column.width > 0 ? column.width : 1) / totalWeight.value) * 100
}

function headerStyle(column: TableColumn): Record<string, string> {
  return { ...styles.value.headerCellStyle, textAlign: column.align }
}

function bodyStyle(
  column: TableColumn,
  rowIndex: number,
): Record<string, string> {
  return styles.value.bodyCellStyle(column, rowIndex)
}

function cellText(row: string[], colIndex: number): string {
  const value = row[colIndex]
  return value == null ? '' : String(value)
}
</script>

<template>
  <!--
    裁剪容器：浏览器表格布局中边框每条至少占 1 CSS px，缩放越小 1px 折合的 mm
    越大，行的渲染最小高会随缩放略微超过元素高度。裁剪保证画布上表格在视觉上
    永不溢出定界框；打印 / PDF 输出按物理 mm 计算，不受此影响。
  -->
  <div class="absolute inset-0 overflow-hidden">
    <table :style="styles.tableStyle">
      <colgroup>
        <col
          v-for="(column, index) in columns"
          :key="index"
          :style="{ width: `${columnPercent(column)}%` }"
        />
      </colgroup>
      <thead v-if="headerVisible">
        <tr :style="{ height: `${styles.headerRowPercent}%` }">
          <th
            v-for="(column, index) in columns"
            :key="index"
            :style="headerStyle(column)"
          >
            {{ column.title }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(row, rowIndex) in rows"
          :key="rowIndex"
          :style="{ height: `${styles.bodyRowPercent}%` }"
        >
          <td
            v-for="(column, colIndex) in columns"
            :key="colIndex"
            :style="bodyStyle(column, rowIndex)"
          >
            {{ cellText(row, colIndex) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
