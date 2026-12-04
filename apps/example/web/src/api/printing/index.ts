import type { TemplateRecord } from '@/api/printing/types'

import { defineQuery, defineQueryNoData } from '@/core/http-client'

export type { TemplateRecord } from '@/api/printing/types'

export type TemplatePayload = Pick<
  TemplateRecord,
  'description' | 'document' | 'name'
>

export interface UpdateTemplateParams {
  id: string
  template: TemplatePayload
}

const create = defineQuery<TemplatePayload, TemplateRecord>(
  (httpClient, template, config) => {
    return httpClient.post('/templates', template, config)
  },
)

const remove = defineQuery<string, void>((httpClient, id, config) => {
  return httpClient.delete(`/templates/${encodeURIComponent(id)}`, config)
})

const templates = defineQueryNoData<TemplateRecord[]>((httpClient, config) => {
  return httpClient.get('/templates', config)
})

const update = defineQuery<UpdateTemplateParams, TemplateRecord>(
  (httpClient, { id, template }, config) => {
    return httpClient.put(
      `/templates/${encodeURIComponent(id)}`,
      template,
      config,
    )
  },
)

export const printingApi = {
  create,
  remove,
  templates,
  update,
}
