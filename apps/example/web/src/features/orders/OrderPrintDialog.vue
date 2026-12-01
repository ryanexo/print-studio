<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref } from 'vue'

import type { Order } from './api'

import { errorMessage } from '../../platform/http'
import PrintDialog from '../printing/PrintDialog.vue'
import { orderApi } from './api'

const visible = ref(false)
const order = ref<Order>()
const input = computed(() =>
  order.value ? { items: order.value.details, order: order.value } : undefined,
)
let requestId = 0
async function open(target: Order | string) {
  const request = ++requestId
  try {
    const result =
      typeof target === 'string' ? await orderApi.detail(target) : target
    if (request !== requestId) return
    order.value = result
    visible.value = true
  } catch (error) {
    if (request === requestId) MessagePlugin.error(errorMessage(error))
  }
}
onBeforeUnmount(() => {
  requestId++
})
defineExpose({ open })
</script>
<template>
  <PrintDialog v-model:visible="visible" :input="input">
    <template #input>
      <div class="order-summary">
        <strong>生产订单</strong>
        <span>{{ order?.orderNo }} · {{ order?.customer }}</span>
        <span>全部 {{ order?.details.length }} 条明细</span>
      </div>
    </template>
  </PrintDialog>
</template>
<style scoped>
.order-summary {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  color: #536174;
  font-size: 13px;
}
.order-summary strong {
  color: #17243b;
}
</style>
