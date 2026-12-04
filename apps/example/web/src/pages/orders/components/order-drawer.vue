<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { Order, OrderDetail } from '@/api'

import { orderApi } from '@/api'
import { extractErrorMessage as errorMessage } from '@/core/errors'

import {
  formatNumber,
  orderPriorityTheme,
  orderStatusTheme,
} from '../utils/order-presentation'

const visible = ref(false)
const loading = ref(false)
const order = ref<Order>()
const emit = defineEmits<{ print: [order: Order] }>()

const detailColumns = [
  { colKey: 'sku', title: '产品编码', width: 110 },
  { colKey: 'productName', ellipsis: true, title: '产品名称', width: 130 },
  { colKey: 'specification', ellipsis: true, title: '规格', width: 110 },
  { colKey: 'barcode', title: '条码', width: 170 },
  { colKey: 'batchNo', title: '批次', width: 110 },
  { colKey: 'productionLine', title: '产线', width: 96 },
  {
    align: 'right' as const,
    cell: 'planned-quantity',
    colKey: 'plannedQuantity',
    title: '计划',
    width: 96,
  },
  {
    align: 'right' as const,
    colKey: 'completedQuantity',
    title: '完成',
    width: 88,
  },
  {
    align: 'right' as const,
    colKey: 'qualifiedQuantity',
    title: '合格',
    width: 88,
  },
  { colKey: 'dueDate', title: '交期', width: 108 },
  {
    align: 'right' as const,
    cell: 'unit-price',
    colKey: 'unitPrice',
    title: '单价',
    width: 88,
  },
  { colKey: 'remark', ellipsis: true, title: '备注' },
]

/** 明细表尾合计行 */
const detailFooter = computed<
  Array<
    Pick<
      OrderDetail,
      | 'completedQuantity'
      | 'plannedQuantity'
      | 'productName'
      | 'qualifiedQuantity'
    >
  >
>(() => {
  const details = order.value?.details ?? []
  return [
    {
      completedQuantity: details.reduce(
        (sum, item) => sum + item.completedQuantity,
        0,
      ),
      plannedQuantity: details.reduce(
        (sum, item) => sum + item.plannedQuantity,
        0,
      ),
      productName: '合计',
      qualifiedQuantity: details.reduce(
        (sum, item) => sum + item.qualifiedQuantity,
        0,
      ),
    },
  ]
})

let requestId = 0
let currentAbort: (() => void) | undefined

async function open(id: string) {
  currentAbort?.()
  const request = ++requestId
  visible.value = true
  loading.value = true
  order.value = undefined
  try {
    const { abort, result } = orderApi.detail(id)
    currentAbort = abort
    const loaded = await result
    if (request === requestId && visible.value) {
      order.value = loaded
    }
  } catch (error) {
    if (request === requestId && visible.value) {
      void MessagePlugin.error(errorMessage(error))
    }
  } finally {
    if (request === requestId) {
      loading.value = false
    }
  }
}

function close(): void {
  visible.value = false
}

function print() {
  if (order.value) {
    visible.value = false
    emit('print', order.value)
  }
}

defineExpose({ open })

watch(visible, (isOpen) => {
  if (!isOpen) {
    requestId++
    currentAbort?.()
  }
})

onBeforeUnmount(() => {
  requestId++
  currentAbort?.()
})
</script>

<template>
  <t-drawer
    v-model:visible="visible"
    :size="'min(1000px, 90vw)'"
    header="生产订单详情"
    :confirm-btn="{
      content: '打印此订单',
      theme: 'primary',
      loading,
      disabled: !order,
    }"
    :cancel-btn="{ content: '关闭', variant: 'outline' }"
    @confirm="print"
    @close="close"
  >
    <t-skeleton
      :loading="loading"
      :row-col="[
        { height: '128px', type: 'rect' },
        { height: '32px', type: 'text' },
        { height: '200px', type: 'rect' },
      ]"
    >
      <template v-if="order">
        <t-descriptions
          bordered
          :column="3"
          size="medium"
          title="订单信息"
          class="order-drawer__section"
        >
          <t-descriptions-item label="订单编号">
            {{ order.orderNo }}
          </t-descriptions-item>
          <t-descriptions-item label="客户">
            {{ order.customer }}
          </t-descriptions-item>
          <t-descriptions-item label="订单状态">
            <t-tag :theme="orderStatusTheme(order.status)" variant="light">
              {{ order.status }}
            </t-tag>
          </t-descriptions-item>
          <t-descriptions-item label="生产车间">
            {{ order.workshop }}
          </t-descriptions-item>
          <t-descriptions-item label="优先级">
            <t-tag :theme="orderPriorityTheme(order.priority)" variant="light">
              {{ order.priority }}
            </t-tag>
          </t-descriptions-item>
          <t-descriptions-item label="计划开工 / 完工">
            {{ order.plannedStartDate }} / {{ order.plannedEndDate }}
          </t-descriptions-item>
        </t-descriptions>
        <div class="order-drawer__section">
          <div class="order-drawer__section-title">
            生产明细
            <t-tag theme="default" variant="outline" size="small">
              {{ order.details.length }} 项
            </t-tag>
          </div>
          <t-table
            row-key="id"
            :columns="detailColumns"
            :data="order.details"
            :foot-data="detailFooter"
            bordered
            size="small"
            hover
          >
            <template #planned-quantity="{ row }">
              {{ formatNumber(row.plannedQuantity) }} {{ row.unit }}
            </template>
            <template #unit-price="{ row }">
              ¥{{ row.unitPrice.toFixed(2) }}
            </template>
          </t-table>
        </div>
      </template>
    </t-skeleton>
  </t-drawer>
</template>

<style scoped>
.order-drawer__section {
  margin-bottom: var(--td-comp-margin-xl);
}

.order-drawer__section-title {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  margin-bottom: var(--td-comp-margin-m);
  color: var(--td-text-color-primary);
  font-size: var(--td-font-size-title-medium);
  font-weight: 600;
}
</style>
