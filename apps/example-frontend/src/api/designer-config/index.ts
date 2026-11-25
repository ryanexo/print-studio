import type { DesignerConfig } from '@printstack/example-contracts'

import { defineQueryNoData } from '@/core/http-client'

import type { DesignerConfigApi } from './types/designer-config-api'

export type { DesignerConfigApi } from './types/designer-config-api'

const get = defineQueryNoData<DesignerConfig>((httpClient, config) => {
  return httpClient.get('/api/designer-config', config)
})

export const designerConfigApi: DesignerConfigApi = { get }
