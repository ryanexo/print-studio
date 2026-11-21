import type {
  TemplateRecord,
  TemplateSummary,
} from '@printstack/example-contracts'
import type { PrintDocument } from '@printstack/print-studio'

/**
 * 模板列表项，见 @printstack/example-contracts 的 TemplateSummary
 */
export type ApiTemplateSummary = TemplateSummary

/**
 * 模板完整记录，见 @printstack/example-contracts 的 TemplateRecord
 */
export type ApiTemplate = TemplateRecord<PrintDocument>

/**
 * GET /api/templates 响应体
 */
export interface TemplateListResult {
  items: ApiTemplateSummary[]
}

/**
 * POST /api/templates 与 PUT /api/templates/:id 请求体
 */
export type TemplateSaveParams = Pick<
  ApiTemplate,
  'description' | 'document' | 'name'
> & {
  id?: string
}
