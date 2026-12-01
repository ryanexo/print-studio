<script setup lang="ts">
import { ref } from 'vue'

import { number, percent } from './api'
import OrderDrawer from './OrderDrawer.vue'
import OrderFilters from './OrderFilters.vue'
import OrderPrintDialog from './OrderPrintDialog.vue'
import OrderTable from './OrderTable.vue'
import { useOrders } from './useOrders'

const { changePage, loading, query, reset, rows, search, total, totals } =
  useOrders(true)
const drawer = ref<InstanceType<typeof OrderDrawer>>()
const printDialog = ref<InstanceType<typeof OrderPrintDialog>>()
</script>
<template>
  <div>
    <div class="page-heading">
      <div>
        <h1>生产订单报表</h1>
        <p>按订单追踪计划、完成及质量指标</p>
      </div>
    </div>
    <OrderFilters
      v-model="query"
      :loading="loading"
      @search="search"
      @reset="reset"
    />
    <div class="metrics">
      <div class="surface metric">
        <div class="metric-label">订单数</div>
        <div class="metric-value">
          {{ number(totals.orders) }}
          <small>单</small>
        </div>
      </div>
      <div class="surface metric">
        <div class="metric-label">计划生产数量</div>
        <div class="metric-value">
          {{ number(totals.plannedQuantity) }}
          <small>件</small>
        </div>
      </div>
      <div class="surface metric">
        <div class="metric-label">已完成数量</div>
        <div class="metric-value">
          {{ number(totals.completedQuantity) }}
          <small>
            件 ·
            {{ percent(totals.completedQuantity, totals.plannedQuantity) }}%
          </small>
        </div>
      </div>
      <div class="surface metric">
        <div class="metric-label">合格数量</div>
        <div class="metric-value">
          {{ number(totals.qualifiedQuantity) }}
          <small>
            件 ·
            {{ percent(totals.qualifiedQuantity, totals.completedQuantity) }}%
          </small>
        </div>
      </div>
    </div>
    <section class="surface table-panel">
      <div class="table-title">
        <div>
          <h2>订单执行明细</h2>
          <span class="muted">汇总指标基于全部筛选结果，共 {{ total }} 条</span>
        </div>
      </div>
      <OrderTable
        :rows="rows"
        :loading="loading"
        report
        @detail="drawer?.open($event)"
        @print="printDialog?.open($event)"
      />
      <div class="pagination">
        <t-pagination
          :current="query.page"
          :page-size="query.pageSize"
          :total="total"
          :page-size-options="[10, 20, 50, 100]"
          @change="changePage"
        />
      </div>
    </section>
    <OrderDrawer ref="drawer" @print="printDialog?.open($event)" />
    <OrderPrintDialog ref="printDialog" />
  </div>
</template>
