import { createDesigner } from '@/create-designer'

import type { MountDesignerOptions, MountedDesigner } from './types'

import { mountDesignerHost } from './mount-designer-host'
import { createPresetDocument } from './presets'

export function attachDesigner(
  container: HTMLElement,
  options: MountDesignerOptions = {},
): MountedDesigner {
  if (options.studio) {
    return mountDesignerHost(options.studio, container, options)
  }

  const studio = createDesigner({
    ...options,
    createDocument:
      options.createDocument ??
      (options.presets
        ? () => createPresetDocument(options.presets)
        : undefined),
  })
  try {
    return mountDesignerHost(studio, container, options, studio.dispose)
  } catch (error) {
    studio.dispose()
    throw error
  }
}
