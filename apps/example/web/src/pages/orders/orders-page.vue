<script setup lang="ts">
import { ref } from 'vue'

import OrderDrawer from './components/order-drawer.vue'
import OrderFilters from './components/order-filters.vue'
import OrderPrintDialog from './components/order-print-dialog.vue'
import OrderTable from './components/order-table.vue'
import { useOrders } from './composables/use-orders'

const { changePage, loading, query, reset, rows, search, total } = useOrders()
const drawer = ref<InstanceType<typeof OrderDrawer>>()
const printDialog = ref<InstanceType<typeof OrderPrintDialog>>()

function showDetail(id: string): void {
  drawer.value?.open(id)
}

function showPrint(id: string): void {
  printDialog.value?.open(id)
}

function changePagination(info: { current: number; pageSize: number }): void {
  changePage(info.current, info.pageSize)
}
</script>

<template>
  <div class="page-view">
    <header class="page-heading">
      <div>
        <h1>生产订单</h1>
        <p>查询订单执行状态，查看生产明细与条码信息</p>
      </div>
    </header>
    <order-filters
      v-model="query"
      :loading="loading"
      @reset="reset"
      @search="search"
    />
    <t-card class="page-card">
      <template #title>订单列表</template>
      <template #actions>
        <t-button variant="outline" :loading="loading" @click="search">
          刷新
        </t-button>
      </template>
      <order-table
        :loading="loading"
        :rows="rows"
        @detail="showDetail"
        @print="showPrint"
      />
      <template #footer>
        <div class="page-card__footer">
          <span>共 {{ total }} 条订单</span>
          <t-pagination
            :current="query.page"
            :page-size="query.pageSize"
            :page-size-options="[10, 20, 50, 100]"
            :total="total"
            @change="changePagination"
          />
        </div>
      </template>
    </t-card>
    <order-drawer ref="drawer" @print="printDialog?.open($event)" />
    <order-print-dialog ref="printDialog" />
  </div>
</template>
