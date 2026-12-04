<script setup lang="ts">
import {
  CheckCircleFilledIcon,
  OrderListIcon,
  TaskIcon,
  VerifiedIcon,
} from 'tdesign-icons-vue-next'
import { computed, ref } from 'vue'

import OrderDrawer from './components/order-drawer.vue'
import OrderFilters from './components/order-filters.vue'
import OrderPrintDialog from './components/order-print-dialog.vue'
import OrderTable from './components/order-table.vue'
import { useOrders } from './composables/use-orders'
import { formatPercent } from './utils/order-presentation'

const { changePage, loading, query, reset, rows, search, total, totals } =
  useOrders(true)
const drawer = ref<InstanceType<typeof OrderDrawer>>()
const printDialog = ref<InstanceType<typeof OrderPrintDialog>>()
const completedRate = computed(() =>
  formatPercent(totals.value.completedQuantity, totals.value.plannedQuantity),
)
const qualifiedRate = computed(() =>
  formatPercent(totals.value.qualifiedQuantity, totals.value.completedQuantity),
)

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
        <h1>生产订单报表</h1>
        <p>按订单追踪计划、完成及质量指标</p>
      </div>
    </header>
    <order-filters
      v-model="query"
      :loading="loading"
      @reset="reset"
      @search="search"
    />
    <div class="report-metrics">
      <t-card>
        <div class="report-metric">
          <span class="report-metric__icon report-metric__icon--blue">
            <order-list-icon />
          </span>
          <t-statistic
            title="订单数"
            :value="totals.orders"
            unit="单"
            color="blue"
          />
        </div>
      </t-card>
      <t-card>
        <div class="report-metric">
          <span class="report-metric__icon report-metric__icon--black">
            <task-icon />
          </span>
          <t-statistic
            title="计划生产数量"
            :value="totals.plannedQuantity"
            unit="件"
            color="black"
          />
        </div>
      </t-card>
      <t-card>
        <div class="report-metric">
          <span class="report-metric__icon report-metric__icon--green">
            <check-circle-filled-icon />
          </span>
          <div class="report-metric__body">
            <t-statistic
              title="已完成数量"
              :value="totals.completedQuantity"
              unit="件"
              color="green"
            />
            <div class="report-metric__footer">
              <t-progress
                :percentage="completedRate"
                :label="false"
                size="small"
              />
              <span>完成率 {{ completedRate }}%</span>
            </div>
          </div>
        </div>
      </t-card>
      <t-card>
        <div class="report-metric">
          <span class="report-metric__icon report-metric__icon--green">
            <verified-icon />
          </span>
          <div class="report-metric__body">
            <t-statistic
              title="合格数量"
              :value="totals.qualifiedQuantity"
              unit="件"
              color="green"
            />
            <div class="report-metric__footer">
              <t-progress
                :percentage="qualifiedRate"
                :label="false"
                size="small"
              />
              <span>合格率 {{ qualifiedRate }}%</span>
            </div>
          </div>
        </div>
      </t-card>
    </div>
    <t-card class="page-card">
      <template #title>订单执行明细</template>
      <template #description>
        汇总指标基于全部筛选结果，共 {{ total }} 条
      </template>
      <order-table
        :loading="loading"
        :report="true"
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
