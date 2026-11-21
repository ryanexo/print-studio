import type { QueryConfig, QueryResult } from '../../../core/http-client'
import type { OrderListParams, OrderListResult } from './params'

export interface OrderApi {
  list(
    params?: OrderListParams,
    config?: QueryConfig,
  ): QueryResult<OrderListResult>
}
