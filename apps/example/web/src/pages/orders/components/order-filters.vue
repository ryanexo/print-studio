<script setup lang="ts">
import { RefreshIcon, SearchIcon } from 'tdesign-icons-vue-next'
import { computed } from 'vue'

import type { OrderQuery } from '@/api'

import { orderStatusOptions } from '../utils/order-presentation'

defineProps<{ loading: boolean }>()
const query = defineModel<OrderQuery>({ required: true })
const emit = defineEmits<{ reset: []; search: [] }>()

/** 日期区间组件返回 [开始, 结束]，与查询模型的 startDate / endDate 双向映射 */
const dateRange = computed<string[]>({
  get: () =>
    query.value.startDate || query.value.endDate
      ? [query.value.startDate, query.value.endDate]
      : [],
  set: (value) => {
    query.value.startDate = value?.[0] ?? ''
    query.value.endDate = value?.[1] ?? ''
  },
})

function submit(): void {
  emit('search')
}

function reset(): void {
  emit('reset')
}
</script>

<template>
  <t-card class="order-filters">
    <t-form @submit="submit">
      <div class="order-filters__grid">
        <t-form-item class="order-filters__item" label="关键词">
          <t-input
            v-model="query.keyword"
            clearable
            placeholder="订单号、产品或条码"
            @enter="submit"
          />
        </t-form-item>
        <t-form-item class="order-filters__item" label="订单状态">
          <t-select
            v-model="query.status"
            clearable
            :options="orderStatusOptions"
            placeholder="全部状态"
          />
        </t-form-item>
        <t-form-item class="order-filters__item" label="客户名称">
          <t-input
            v-model="query.customer"
            clearable
            placeholder="请输入客户名称"
            @enter="submit"
          />
        </t-form-item>
        <t-form-item class="order-filters__item" label="计划开工日期">
          <t-date-range-picker
            v-model="dateRange"
            clearable
            :placeholder="['开始日期', '结束日期']"
          />
        </t-form-item>
      </div>
      <div class="order-filters__actions">
        <t-button variant="outline" @click="reset">
          <template #icon><refresh-icon /></template>
          重置
        </t-button>
        <t-button :loading="loading" @click="submit">
          <template #icon><search-icon /></template>
          查询
        </t-button>
      </div>
    </t-form>
  </t-card>
</template>
