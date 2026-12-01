<script setup lang="ts">
import { ref } from 'vue'

import OrderDrawer from './OrderDrawer.vue'
import OrderFilters from './OrderFilters.vue'
import OrderPrintDialog from './OrderPrintDialog.vue'
import OrderTable from './OrderTable.vue'
import { useOrders } from './useOrders'

const { changePage, loading, query, reset, rows, search, total } = useOrders()
const drawer = ref<InstanceType<typeof OrderDrawer>>()
const printDialog = ref<InstanceType<typeof OrderPrintDialog>>()
</script>
<template>
  <div>
    <div class="page-heading">
      <div>
        <h1>生产订单</h1>
        <p>查询订单执行状态，查看生产明细与条码信息</p>
      </div>
    </div>
    <OrderFilters
      v-model="query"
      :loading="loading"
      @search="search"
      @reset="reset"
    />
    <section class="surface table-panel">
      <div class="table-title">
        <div>
          <h2>订单列表</h2>
          <span class="muted">共 {{ total }} 条订单</span>
        </div>
        <t-button variant="outline" theme="default" @click="search">
          刷新
        </t-button>
      </div>
      <OrderTable
        :rows="rows"
        :loading="loading"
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
