import type {
  Order,
  OrderQuery,
  OrderReport,
  OrderSummary,
  Page,
} from '@/api/orders/types'

import { defineQuery } from '@/core/http-client'

export type {
  Order,
  OrderDetail,
  OrderPriority,
  OrderQuery,
  OrderReport,
  OrderStatus,
  OrderSummary,
  Page,
} from '@/api/orders/types'

export const emptyOrderQuery: OrderQuery = {
  customer: '',
  endDate: '',
  keyword: '',
  page: 1,
  pageSize: 20,
  startDate: '',
  status: '',
}

export const emptyReportTotals: OrderReport['totals'] = {
  completedQuantity: 0,
  orders: 0,
  plannedQuantity: 0,
  qualifiedQuantity: 0,
}

const detail = defineQuery<string, Order>((httpClient, id, config) => {
  return httpClient.get(`/orders/${encodeURIComponent(id)}`, config)
})

const list = defineQuery<OrderQuery, Page<OrderSummary>>(
  (httpClient, params, config) => {
    const request: typeof config = { ...config, params }
    return httpClient.get('/orders', request)
  },
)

const report = defineQuery<OrderQuery, OrderReport>(
  (httpClient, params, config) => {
    const request: typeof config = { ...config, params }
    return httpClient.get('/reports/orders', request)
  },
)

export const orderApi = {
  detail,
  list,
  report,
}
