import type { PluginResources } from '@/designer/plugins/types'

import { createPenElement } from './element'

export const penPluginResources: PluginResources = {
  elements: () => [createPenElement()],
}
