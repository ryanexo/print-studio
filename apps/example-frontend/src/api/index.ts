import type {
  DesignerConfig,
  ProductionOrder,
  TemplateComponent,
  TemplateRecord,
  TemplateSummary,
} from '@printstack/example-contracts'
import type { PrintDocument } from '@printstack/print-studio'

import { request, requestJson } from '../core/http-client'

export type ApiTemplateSummary = TemplateSummary
export type ApiTemplate = TemplateRecord<PrintDocument>

export async function listTemplates(): Promise<ApiTemplateSummary[]> {
  const result = await requestJson<{ items: ApiTemplateSummary[] }>(
    '/api/templates',
  )
  return result.items
}

export function getTemplate(
  id: string,
  signal?: AbortSignal,
): Promise<ApiTemplate> {
  return requestJson<ApiTemplate>(`/api/templates/${encodeURIComponent(id)}`, {
    signal,
  })
}

export async function saveTemplate(
  payload: Pick<ApiTemplate, 'description' | 'document' | 'name'> & {
    id?: string
  },
): Promise<ApiTemplate> {
  const method = payload.id ? 'PUT' : 'POST'
  const url = payload.id
    ? `/api/templates/${encodeURIComponent(payload.id)}`
    : '/api/templates'
  return requestJson<ApiTemplate>(url, {
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
    method,
  })
}

export async function deleteTemplate(id: string): Promise<void> {
  await request(`/api/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function listOrders(
  filters: { keyword?: string; status?: string } = {},
  signal?: AbortSignal,
): Promise<ProductionOrder[]> {
  const query = new URLSearchParams()
  if (filters.keyword?.trim()) {
    query.set('keyword', filters.keyword.trim())
  }
  if (filters.status) {
    query.set('status', filters.status)
  }
  const result = await requestJson<{ items: ProductionOrder[] }>(
    `/api/orders?${query.toString()}`,
    { signal },
  )
  return result.items
}

export async function listComponents(): Promise<TemplateComponent[]> {
  const result = await requestJson<{ items: TemplateComponent[] }>(
    '/api/template-components',
  )
  return result.items
}

export function getDesignerConfig(): Promise<DesignerConfig> {
  return requestJson<DesignerConfig>('/api/designer-config')
}

export function getDefaultTemplate(signal?: AbortSignal): Promise<ApiTemplate> {
  return requestJson<ApiTemplate>('/api/template-default', { signal })
}
