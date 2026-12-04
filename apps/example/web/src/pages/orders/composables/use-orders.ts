import { MessagePlugin } from 'tdesign-vue-next'
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'

import type { OrderQuery, OrderReport, OrderSummary, Page } from '@/api'

import { emptyOrderQuery, emptyReportTotals, orderApi } from '@/api'
import { extractErrorMessage as errorMessage } from '@/core/errors'

type OrderListResult = Page<OrderSummary> & Partial<Pick<OrderReport, 'totals'>>

export function useOrders(report = false) {
  const query = reactive<OrderQuery>({ ...emptyOrderQuery })
  const rows = ref<OrderSummary[]>([])
  const total = ref(0)
  const totals = ref<OrderReport['totals']>({ ...emptyReportTotals })
  const loading = ref(false)
  let requestId = 0
  let currentAbort: (() => void) | undefined

  async function load(): Promise<void> {
    currentAbort?.()
    const currentRequestId = ++requestId
    loading.value = true
    try {
      const request = report ? orderApi.report(query) : orderApi.list(query)
      currentAbort = request.abort
      const result: OrderListResult = await request.result
      if (currentRequestId !== requestId) {
        return
      }
      rows.value = result.items
      total.value = result.total
      if (result.totals) {
        totals.value = result.totals
      }
    } catch (error) {
      if (currentRequestId === requestId) {
        void MessagePlugin.error(errorMessage(error))
      }
    } finally {
      if (currentRequestId === requestId) {
        currentAbort = undefined
        loading.value = false
      }
    }
  }

  function search(): void {
    query.page = 1
    void load()
  }

  function reset(): void {
    Object.assign(query, emptyOrderQuery)
    void load()
  }

  function changePage(page: number, pageSize: number): void {
    query.page = query.pageSize === pageSize ? page : 1
    query.pageSize = pageSize
    void load()
  }

  onMounted(() => {
    void load()
  })
  onBeforeUnmount(() => {
    requestId++
    currentAbort?.()
  })

  return { changePage, loading, query, reset, rows, search, total, totals }
}
