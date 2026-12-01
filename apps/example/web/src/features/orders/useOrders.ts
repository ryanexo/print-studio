import { MessagePlugin } from 'tdesign-vue-next'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import type { OrderQuery, OrderSummary, Page, Report } from './api'

import { errorMessage } from '../../platform/http'
import { orderApi } from './api'

export function useOrders(report = false) {
  const query = reactive<OrderQuery>({
    customer: '',
    endDate: '',
    keyword: '',
    page: 1,
    pageSize: 20,
    startDate: '',
    status: '',
  })
  const rows = ref<OrderSummary[]>([])
  const total = ref(0)
  const totals = ref<Report['totals']>({
    completedQuantity: 0,
    orders: 0,
    plannedQuantity: 0,
    qualifiedQuantity: 0,
  })
  const loading = ref(false)
  let requestId = 0
  async function load() {
    const request = ++requestId
    loading.value = true
    try {
      const result: Page<OrderSummary> & { totals?: Report['totals'] } = report
        ? await orderApi.report(query)
        : await orderApi.list(query)
      if (request !== requestId) return
      rows.value = result.items
      total.value = result.total
      if (result.totals) totals.value = result.totals
    } catch (error) {
      if (request === requestId) MessagePlugin.error(errorMessage(error))
    } finally {
      if (request === requestId) loading.value = false
    }
  }
  function search() {
    query.page = 1
    void load()
  }
  function reset() {
    Object.assign(query, {
      customer: '',
      endDate: '',
      keyword: '',
      page: 1,
      startDate: '',
      status: '',
    })
    void load()
  }
  function changePage(info: { current: number; pageSize: number }) {
    query.page = query.pageSize === info.pageSize ? info.current : 1
    query.pageSize = info.pageSize
    void load()
  }
  onMounted(load)
  onBeforeUnmount(() => {
    requestId++
  })
  return {
    changePage,
    load,
    loading,
    query,
    reset,
    rows,
    search,
    total,
    totals,
  }
}
