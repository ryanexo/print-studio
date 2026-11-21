import type { DesignerConfig } from '@printstack/example-contracts'

import type { QueryConfig, QueryResult } from '../../../core/http-client'

export interface DesignerConfigApi {
  get(config?: QueryConfig): QueryResult<DesignerConfig>
}
