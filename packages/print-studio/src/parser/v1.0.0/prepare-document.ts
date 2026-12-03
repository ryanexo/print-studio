import type { ExpandResult } from '../../core/document-expand'
import type { ElementRegistry } from '../../core/element-registry'
import type { PrintDocument } from '../../core/types'

import { WarningCollector } from '../../core/data-context'
import { expandDocument } from '../../core/document-expand'
import { resolvePageTemplates } from '../../core/document-model'
import { resolveDocumentVariables } from '../../core/document-variable-resolver'
import { elementRegistry } from '../../core/element-registry'

export function prepareDocument(
  document: PrintDocument,
  input?: Record<string, unknown>,
  elements: ElementRegistry = elementRegistry,
): ExpandResult {
  if (input !== undefined) {
    return expandDocument(document, input, elements)
  }

  const warnings = new WarningCollector()
  return {
    document: resolveDocumentVariables(
      resolvePageTemplates(document, undefined, (message) =>
        warnings.add(message),
      ),
    ),
    warnings: warnings.list(),
  }
}
