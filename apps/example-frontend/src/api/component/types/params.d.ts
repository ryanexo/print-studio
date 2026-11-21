import type { TemplateComponent } from '@printstack/example-contracts'

/**
 * GET /api/template-components 响应体
 */
export interface ComponentListResult {
  items: TemplateComponent[]
}
