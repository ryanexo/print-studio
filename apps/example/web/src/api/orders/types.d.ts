export type OrderStatus = '已完成' | '已暂停' | '待排产' | '生产中'
export type OrderPriority = '普通' | '紧急'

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
  priority: OrderPriority
  status: OrderStatus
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
  status: '' | OrderStatus
}

export interface Page<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export interface OrderReport extends Page<OrderSummary> {
  totals: {
    completedQuantity: number
    orders: number
    plannedQuantity: number
    qualifiedQuantity: number
  }
}
