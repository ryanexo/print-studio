import { http } from '../../platform/http'

export interface OrderDetail {
  barcode: string
  batchNo: string
  completedQuantity: number
  dueDate: string
  id: string
  plannedQuantity: number
  productionLine: string
  productName: string
  qualifiedQuantity: number
  remark: string
  sku: string
  specification: string
  unit: string
  unitPrice: number
}
export interface Order {
  createdAt: string
  customer: string
  details: OrderDetail[]
  id: string
  orderNo: string
  plannedEndDate: string
  plannedStartDate: string
  priority: string
  status: string
  workshop: string
}
export interface OrderSummary extends Omit<Order, 'details'> {
  completedQuantity: number
  itemCount: number
  plannedQuantity: number
  qualifiedQuantity: number
}
export interface OrderQuery {
  customer: string
  endDate: string
  keyword: string
  page: number
  pageSize: number
  startDate: string
  status: string
}
export interface Page<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}
export interface Report extends Page<OrderSummary> {
  totals: {
    completedQuantity: number
    orders: number
    plannedQuantity: number
    qualifiedQuantity: number
  }
}
export const orderApi = {
  detail: (id: string) =>
    http.get<Order>(`/orders/${encodeURIComponent(id)}`).then((r) => r.data),
  list: (params: OrderQuery) =>
    http.get<Page<OrderSummary>>('/orders', { params }).then((r) => r.data),
  report: (params: OrderQuery) =>
    http.get<Report>('/reports/orders', { params }).then((r) => r.data),
}
export const number = (value: number) => value.toLocaleString('zh-CN')
export const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 100) : 0
