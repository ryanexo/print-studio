import type { PluginResources } from '@/designer/plugins/types'

import { createPenElement } from './element'
import { penLocale } from './locale'

export const penPluginResources: PluginResources = {
  elements: () => [createPenElement()],
  locales: [penLocale],
}
