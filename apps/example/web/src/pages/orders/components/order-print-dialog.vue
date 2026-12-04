<script setup lang="ts">
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref } from 'vue'

import type { Order } from '@/api'

import { orderApi } from '@/api'
import { extractErrorMessage as errorMessage } from '@/core/errors'

import PrintDialog from './print-dialog.vue'

const visible = ref(false)
const order = ref<Order>()
const input = computed(() =>
  order.value ? { items: order.value.details, order: order.value } : undefined,
)
let requestId = 0
let currentAbort: (() => void) | undefined
async function open(target: Order | string) {
  currentAbort?.()
  const request = ++requestId
  try {
    let result: Order
    if (typeof target === 'string') {
      const query = orderApi.detail(target)
      currentAbort = query.abort
      result = await query.result
    } else {
      result = target
    }
    if (request !== requestId) {
      return
    }
    order.value = result
    visible.value = true
  } catch (error) {
    if (request === requestId) {
      void MessagePlugin.error(errorMessage(error))
    }
  }
}
defineExpose({ open })

onBeforeUnmount(() => {
  requestId++
  currentAbort?.()
})
</script>
<template>
  <print-dialog v-model:visible="visible" :input="input">
    <template #input>
      <div class="order-summary">
        <span class="order-summary__tag">生产订单</span>
        <strong>{{ order?.orderNo }}</strong>
        <span>{{ order?.customer }}</span>
        <t-tag theme="default" variant="outline" size="small">
          全部 {{ order?.details.length }} 条明细
        </t-tag>
      </div>
    </template>
  </print-dialog>
</template>
<style scoped>
.order-summary {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  padding: 10px 14px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-medium);
  color: var(--td-text-color-secondary);
  font-size: 13px;
}
.order-summary strong {
  color: var(--td-text-color-primary);
}
.order-summary__tag {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}
</style>
