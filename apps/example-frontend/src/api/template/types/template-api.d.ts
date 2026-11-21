import type { QueryConfig, QueryResult } from '../../../core/http-client'
import type {
  ApiTemplate,
  TemplateListResult,
  TemplateSaveParams,
} from './params'

export interface TemplateApi {
  get(id: string, config?: QueryConfig): QueryResult<ApiTemplate>
  getDefault(config?: QueryConfig): QueryResult<ApiTemplate>
  list(config?: QueryConfig): QueryResult<TemplateListResult>
  remove(id: string, config?: QueryConfig): QueryResult<void>
  save(data: TemplateSaveParams, config?: QueryConfig): QueryResult<ApiTemplate>
}
