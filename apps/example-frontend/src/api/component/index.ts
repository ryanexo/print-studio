import type { ComponentApi } from './types/component-api'
import type { ComponentListResult } from './types/params'

import { defineQueryNoData } from '../../core/http-client'

export type { ComponentApi } from './types/component-api'

const list = defineQueryNoData<ComponentListResult>((httpClient, config) => {
  return httpClient.get('/api/template-components', config)
})

export const componentApi: ComponentApi = { list }
