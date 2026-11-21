import type { OrderApi } from './types/order-api'
import type { OrderListParams, OrderListResult } from './types/params'

import { defineQuery } from '../../core/http-client'

export type { OrderApi } from './types/order-api'

/**
 * 从订单筛选条件构造非空查询参数。
 */
function toRequestParams(params: OrderListParams): Record<string, string> {
  const requestParams: Record<string, string> = {}
  const keyword = params.keyword?.trim()

  if (keyword) {
    requestParams.keyword = keyword
  }
  if (params.status) {
    requestParams.status = params.status
  }

  return requestParams
}

const list = defineQuery<OrderListParams | undefined, OrderListResult>(
  (httpClient, params = {}, config) => {
    return httpClient.get('/api/orders', {
      ...config,
      params: toRequestParams(params),
    })
  },
)

export const orderApi: OrderApi = { list }
