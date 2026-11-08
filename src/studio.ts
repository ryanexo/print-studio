import type { DesignStudio, PrintStudioOptions } from './studio-types'

import { createStudioFacade } from './designer/facade/print-studio'

export function createPrintStudio(
  options: PrintStudioOptions = {},
): DesignStudio {
  return createStudioFacade(options)
}
