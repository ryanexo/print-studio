<script setup lang="ts">
import type { OrderSummary } from '@/api'

import {
  formatNumber,
  formatPercent,
  orderPriorityTheme,
  orderStatusTheme,
} from '../utils/order-presentation'

const props = defineProps<{
  loading: boolean
  report?: boolean
  rows: OrderSummary[]
}>()
const emit = defineEmits<{ detail: [id: string]; print: [id: string] }>()

const baseColumns = [
  {
    cell: 'order-no',
    colKey: 'orderNo',
    fixed: 'left' as const,
    title: '订单编号',
    width: 150,
  },
  { colKey: 'customer', ellipsis: true, title: '客户', width: 120 },
  { cell: 'status', colKey: 'status', title: '状态', width: 92 },
  { cell: 'priority', colKey: 'priority', title: '优先级', width: 84 },
  { colKey: 'workshop', title: '生产车间', width: 96 },
  { colKey: 'plannedStartDate', title: '计划开工', width: 118 },
  { colKey: 'plannedEndDate', title: '计划完工', width: 118 },
  {
    align: 'right' as const,
    cell: 'planned-quantity',
    colKey: 'plannedQuantity',
    title: '计划数量',
    width: 92,
  },
  {
    align: 'right' as const,
    cell: 'completed-quantity',
    colKey: 'completedQuantity',
    title: '完成数量',
    width: 92,
  },
  { cell: 'progress', colKey: 'progress', title: '完成进度', width: 160 },
]
const reportColumns = [
  {
    align: 'right' as const,
    cell: 'qualified-quantity',
    colKey: 'qualifiedQuantity',
    title: '合格数量',
    width: 96,
  },
  {
    align: 'right' as const,
    cell: 'qualified-rate',
    colKey: 'qualifiedRate',
    title: '合格率',
    width: 88,
  },
]
const columns = [
  ...baseColumns,
  ...(props.report ? reportColumns : []),
  { colKey: 'actions', fixed: 'right' as const, title: '操作', width: 132 },
]

function openDetail(id: string): void {
  emit('detail', id)
}

function openPrint(id: string): void {
  emit('print', id)
}
</script>

<template>
  <t-table
    class="order-table"
    row-key="id"
    :columns="columns"
    :data="rows"
    :loading="loading"
    bordered
    hover
    resizable
    stripe
  >
    <template #order-no="{ row }">
      <t-link theme="primary" @click="openDetail(row.id)">
        {{ row.orderNo }}
      </t-link>
    </template>
    <template #status="{ row }">
      <t-tag :theme="orderStatusTheme(row.status)" variant="light">
        {{ row.status }}
      </t-tag>
    </template>
    <template #priority="{ row }">
      <t-tag :theme="orderPriorityTheme(row.priority)" variant="light">
        {{ row.priority }}
      </t-tag>
    </template>
    <template #planned-quantity="{ row }">
      {{ formatNumber(row.plannedQuantity) }}
    </template>
    <template #completed-quantity="{ row }">
      {{ formatNumber(row.completedQuantity) }}
    </template>
    <template #progress="{ row }">
      <div class="order-table__progress">
        <t-progress
          :percentage="
            formatPercent(row.completedQuantity, row.plannedQuantity)
          "
          :label="false"
          size="small"
        />
        <span>
          {{ formatPercent(row.completedQuantity, row.plannedQuantity) }}%
        </span>
      </div>
    </template>
    <template #qualified-quantity="{ row }">
      {{ formatNumber(row.qualifiedQuantity) }}
    </template>
    <template #qualified-rate="{ row }">
      {{ formatPercent(row.qualifiedQuantity, row.completedQuantity) }}%
    </template>
    <template #actions="{ row }">
      <t-space :size="8">
        <t-button size="small" variant="text" @click="openDetail(row.id)">
          查看明细
        </t-button>
        <t-button size="small" variant="text" @click="openPrint(row.id)">
          打印
        </t-button>
      </t-space>
    </template>
    <template #empty><t-empty description="暂无符合条件的订单" /></template>
  </t-table>
</template>
