<script setup lang="ts">
import type { OrderSummary } from './api'

import { number, percent } from './api'

defineProps<{ loading: boolean; report?: boolean; rows: OrderSummary[] }>()
defineEmits<{ detail: [id: string]; print: [id: string] }>()
const theme = (status: string) =>
  (({
    已完成: 'success',
    已暂停: 'default',
    待排产: 'warning',
    生产中: 'primary',
  })[status] || 'default') as 'default' | 'primary' | 'success' | 'warning'
</script>
<template>
  <div class="table-scroll">
    <table class="data-table">
      <thead>
        <tr>
          <th>订单编号</th>
          <th>客户</th>
          <th>状态</th>
          <th>优先级</th>
          <th>生产车间</th>
          <th>计划开工</th>
          <th>计划完工</th>
          <th>计划数量</th>
          <th>完成数量</th>
          <th>完成进度</th>
          <th v-if="report">合格数量</th>
          <th v-if="report">合格率</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <td>
            <button class="link" @click="$emit('detail', row.id)">
              {{ row.orderNo }}
            </button>
          </td>
          <td>{{ row.customer }}</td>
          <td>
            <t-tag :theme="theme(row.status)" variant="light" size="small">
              {{ row.status }}
            </t-tag>
          </td>
          <td>
            <span :style="{ color: row.priority === '紧急' ? '#df7040' : '' }">
              {{ row.priority }}
            </span>
          </td>
          <td>{{ row.workshop }}</td>
          <td>{{ row.plannedStartDate }}</td>
          <td>{{ row.plannedEndDate }}</td>
          <td>{{ number(row.plannedQuantity) }}</td>
          <td>{{ number(row.completedQuantity) }}</td>
          <td>
            <span class="progress-track">
              <span
                class="progress-fill"
                :style="{
                  display: 'block',
                  width:
                    percent(row.completedQuantity, row.plannedQuantity) + '%',
                }"
              ></span>
            </span>
            {{ percent(row.completedQuantity, row.plannedQuantity) }}%
          </td>
          <td v-if="report">{{ number(row.qualifiedQuantity) }}</td>
          <td v-if="report">
            {{ percent(row.qualifiedQuantity, row.completedQuantity) }}%
          </td>
          <td>
            <button class="link" @click="$emit('detail', row.id)">
              查看明细
            </button>
            <button class="link print-link" @click="$emit('print', row.id)">
              打印
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="!rows.length" class="empty">
      {{ loading ? '正在加载数据…' : '暂无符合条件的订单' }}
    </div>
  </div>
</template>
