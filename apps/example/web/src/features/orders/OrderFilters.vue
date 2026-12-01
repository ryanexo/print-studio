<script setup lang="ts">
import { RefreshIcon, SearchIcon } from 'tdesign-icons-vue-next'

import type { OrderQuery } from './api'

defineProps<{ loading: boolean }>()
const query = defineModel<OrderQuery>({ required: true })
defineEmits<{ reset: []; search: [] }>()
const statuses = ['待排产', '生产中', '已完成', '已暂停'].map((value) => ({
  label: value,
  value,
}))
</script>
<template>
  <section class="surface filter-panel">
    <div class="filter-grid">
      <div class="filter-field">
        <label>订单号 / 产品 / 条码</label>
        <t-input
          v-model="query.keyword"
          clearable
          placeholder="请输入关键词"
          @enter="$emit('search')"
        />
      </div>
      <div class="filter-field">
        <label>订单状态</label>
        <t-select
          v-model="query.status"
          :options="statuses"
          clearable
          placeholder="全部状态"
        />
      </div>
      <div class="filter-field">
        <label>客户名称</label>
        <t-input
          v-model="query.customer"
          clearable
          placeholder="请输入客户名称"
          @enter="$emit('search')"
        />
      </div>
      <div class="filter-field">
        <label>计划开工日期</label>
        <div style="display: flex; align-items: center; gap: 6px">
          <t-date-picker
            v-model="query.startDate"
            clearable
            placeholder="开始日期"
          />
          <span class="muted">至</span>
          <t-date-picker
            v-model="query.endDate"
            clearable
            placeholder="结束日期"
          />
        </div>
      </div>
    </div>
    <div class="filter-actions">
      <t-button :disabled="loading" @click="$emit('search')">
        <template #icon><SearchIcon /></template>
        查询
      </t-button>
      <t-button variant="outline" theme="default" @click="$emit('reset')">
        <template #icon><RefreshIcon /></template>
        重置
      </t-button>
    </div>
  </section>
</template>
