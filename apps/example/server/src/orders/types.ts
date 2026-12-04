export type OrderPriority = '普通' | '紧急'

export const orderStatuses = ['待排产', '生产中', '已完成', '已暂停'] as const

export type OrderStatus = (typeof orderStatuses)[number]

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

export interface ProductionOrder {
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

export type OrderSummary = Omit<ProductionOrder, 'details'> & {
  completedQuantity: number
  itemCount: number
  plannedQuantity: number
  qualifiedQuantity: number
}

export interface OrderQuery {
  customer?: string
  endDate?: string
  keyword?: string
  page: number
  pageSize: number
  startDate?: string
  status?: OrderStatus
}
