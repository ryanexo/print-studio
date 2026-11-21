import type {
  ApiTemplate,
  TemplateListResult,
  TemplateSaveParams,
} from './types/params'
import type { TemplateApi } from './types/template-api'

import { defineQuery, defineQueryNoData } from '../../core/http-client'

export type { ApiTemplate, ApiTemplateSummary } from './types/params'
export type { TemplateApi } from './types/template-api'

const get = defineQuery<string, ApiTemplate>((httpClient, id, config) => {
  return httpClient.get(`/api/templates/${encodeURIComponent(id)}`, config)
})

const getDefault = defineQueryNoData<ApiTemplate>((httpClient, config) => {
  return httpClient.get('/api/template-default', config)
})

const list = defineQueryNoData<TemplateListResult>((httpClient, config) => {
  return httpClient.get('/api/templates', config)
})

const remove = defineQuery<string, void>((httpClient, id, config) => {
  return httpClient.delete(`/api/templates/${encodeURIComponent(id)}`, config)
})

const save = defineQuery<TemplateSaveParams, ApiTemplate>(
  (httpClient, data, config) => {
    if (data.id) {
      return httpClient.put(
        `/api/templates/${encodeURIComponent(data.id)}`,
        data,
        config,
      )
    }
    return httpClient.post('/api/templates', data, config)
  },
)

export const templateApi: TemplateApi = { get, getDefault, list, remove, save }
