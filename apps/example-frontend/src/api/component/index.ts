import { defineQueryNoData } from '@/core/http-client'

import type { ComponentApi } from './types/component-api'
import type { ComponentListResult } from './types/params'

export type { ComponentApi } from './types/component-api'

const list = defineQueryNoData<ComponentListResult>((httpClient, config) => {
  return httpClient.get('/api/template-components', config)
})

export const componentApi: ComponentApi = { list }
