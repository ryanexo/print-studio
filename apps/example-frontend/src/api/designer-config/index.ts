import type { DesignerConfig } from '@printstack/example-contracts'

import type { DesignerConfigApi } from './types/designer-config-api'

import { defineQueryNoData } from '../../core/http-client'

export type { DesignerConfigApi } from './types/designer-config-api'

const get = defineQueryNoData<DesignerConfig>((httpClient, config) => {
  return httpClient.get('/api/designer-config', config)
})

export const designerConfigApi: DesignerConfigApi = { get }
