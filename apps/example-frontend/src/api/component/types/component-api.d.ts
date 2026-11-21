import type { QueryConfig, QueryResult } from '../../../core/http-client'
import type { ComponentListResult } from './params'

export interface ComponentApi {
  list(config?: QueryConfig): QueryResult<ComponentListResult>
}
