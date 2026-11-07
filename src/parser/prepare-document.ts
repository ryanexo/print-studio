import type { ExpandResult } from '@/core/document-expand'
import type { PrintDocument } from '@/core/types'

import { expandDocument } from '@/core/document-expand'
import { resolvePageTemplates } from '@/core/document-model'
import { resolveDocumentVariables } from '@/core/document-variable-resolver'

export function prepareDocument(
  document: PrintDocument,
  input?: Record<string, unknown>,
): ExpandResult {
  if (input !== undefined) {
    return expandDocument(document, input)
  }

  return {
    document: resolveDocumentVariables(resolvePageTemplates(document)),
    warnings: [],
  }
}
