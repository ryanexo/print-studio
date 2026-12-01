import type { PrintDocument } from '@printstack/print-studio'

import { http } from '../../platform/http'

export interface TemplateRecord {
  createdAt: string
  description: string
  document: PrintDocument
  id: string
  name: string
  updatedAt: string
}
export const printingApi = {
  async create(
    template: Pick<TemplateRecord, 'description' | 'document' | 'name'>,
  ) {
    return (await http.post<TemplateRecord>('/templates', template)).data
  },
  async remove(id: string) {
    await http.delete(`/templates/${encodeURIComponent(id)}`)
  },
  async templates() {
    return (await http.get<TemplateRecord[]>('/templates')).data
  },
  async update(
    id: string,
    template: Pick<TemplateRecord, 'description' | 'document' | 'name'>,
  ) {
    return (
      await http.put<TemplateRecord>(
        `/templates/${encodeURIComponent(id)}`,
        template,
      )
    ).data
  },
}
