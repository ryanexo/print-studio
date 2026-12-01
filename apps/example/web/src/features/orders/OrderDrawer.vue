<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { ref, watch } from 'vue'

import type { Order } from './api'

import { errorMessage } from '../../platform/http'
import { number, orderApi } from './api'

const visible = ref(false)
const loading = ref(false)
const order = ref<Order>()
const emit = defineEmits<{ print: [order: Order] }>()
let requestId = 0
watch(visible, (open) => {
  if (!open) requestId++
})
async function open(id: string) {
  const request = ++requestId
  visible.value = true
  loading.value = true
  order.value = undefined
  try {
    const loaded = await orderApi.detail(id)
    if (request === requestId && visible.value) order.value = loaded
  } catch (error) {
    if (request === requestId && visible.value)
      MessagePlugin.error(errorMessage(error))
  } finally {
    if (request === requestId) loading.value = false
  }
}
function print() {
  if (order.value) {
    visible.value = false
    emit('print', order.value)
  }
}
defineExpose({ open })
</script>
<template>
  <t-drawer
    v-model:visible="visible"
    :size="'min(1000px, 90vw)'"
    header="生产订单详情"
    :footer="false"
  >
    <div v-if="loading" class="empty">正在加载…</div>
    <template v-else-if="order">
      <div
        style="display: flex; justify-content: flex-end; margin-bottom: 20px"
      >
        <t-button @click="print">打印此订单</t-button>
      </div>
      <div class="detail-grid">
        <div>
          <small>订单编号</small>
          <strong>{{ order.orderNo }}</strong>
        </div>
        <div>
          <small>客户</small>
          <strong>{{ order.customer }}</strong>
        </div>
        <div>
          <small>订单状态</small>
          <strong>{{ order.status }}</strong>
        </div>
        <div>
          <small>生产车间</small>
          <strong>{{ order.workshop }}</strong>
        </div>
        <div>
          <small>计划开工 / 完工</small>
          <strong>
            {{ order.plannedStartDate }} / {{ order.plannedEndDate }}
          </strong>
        </div>
        <div>
          <small>优先级</small>
          <strong>{{ order.priority }}</strong>
        </div>
      </div>
      <div class="drawer-section">
        生产明细
        <span class="muted">{{ order.details.length }} 项</span>
      </div>
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>产品编码</th>
              <th>产品名称</th>
              <th>规格</th>
              <th>条码</th>
              <th>批次</th>
              <th>产线</th>
              <th>计划</th>
              <th>完成</th>
              <th>合格</th>
              <th>交期</th>
              <th>单价</th>
              <th>备注</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in order.details" :key="item.id">
              <td>{{ item.sku }}</td>
              <td>{{ item.productName }}</td>
              <td>{{ item.specification }}</td>
              <td>{{ item.barcode }}</td>
              <td>{{ item.batchNo }}</td>
              <td>{{ item.productionLine }}</td>
              <td>{{ number(item.plannedQuantity) }} {{ item.unit }}</td>
              <td>{{ number(item.completedQuantity) }}</td>
              <td>{{ number(item.qualifiedQuantity) }}</td>
              <td>{{ item.dueDate }}</td>
              <td>¥{{ item.unitPrice.toFixed(2) }}</td>
              <td>{{ item.remark || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </t-drawer>
</template>
