import type { ProductionOrder } from '@printstack/example-contracts'

/**
 * GET /api/orders 查询参数
 */
export interface OrderListParams {
  keyword?: string
  status?: string
}

/**
 * GET /api/orders 响应体
 */
export interface OrderListResult {
  items: ProductionOrder[]
}
