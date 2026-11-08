import type { DesignStudio, PrintStudioOptions } from './studio-types'

import {
  createBlankTemplate,
  createPage,
  DOCUMENT_VERSION,
} from './core/document-model'
import { createEditorRuntime } from './designer/context/editor-runtime'
import { createStudioFacade } from './designer/facade/print-studio'
import { trans } from './locales/runtime'

export function createPrintStudio(
  options: PrintStudioOptions = {},
): DesignStudio {
  const context = createEditorRuntime({
    createDocument: () => {
      return {
        name: trans('core.documentModel.defaultDocumentName'),
        pages: [createPage()],
        templates: [createBlankTemplate()],
        version: DOCUMENT_VERSION,
      }
    },
    ...options,
  })

  try {
    return createStudioFacade(context, options, () => context.dispose?.())
  } catch (error) {
    context.dispose?.()
    throw error
  }
}
