import type { ExpandResult } from '../../core/document-expand'
import type { ElementRegistry } from '../../core/element-registry'
import type { PrintDocument } from '../../core/types'

import { WarningCollector } from '../../core/data-context'
import {
  expandDocument,
  expandDocumentForPreview,
} from '../../core/document-expand'
import { resolvePageTemplates } from '../../core/document-model'
import { resolveDocumentVariables } from '../../core/document-variable-resolver'
import { elementRegistry } from '../../core/element-registry'
import { applyGroupVisibility } from '../../core/layer-groups'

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
      resolvePageTemplates(
        applyGroupVisibility(document),
        undefined,
        (message) => warnings.add(message),
      ),
    ),
    warnings: warnings.list(),
  }
}

/** 预览分段展开；不改变原有完整输出的同步文档准备。 */
export async function prepareDocumentForPreview(
  document: PrintDocument,
  input: Record<string, unknown> | undefined,
  elements: ElementRegistry,
  signal?: AbortSignal,
): Promise<ExpandResult> {
  return input === undefined
    ? prepareDocument(document, input, elements)
    : expandDocumentForPreview(document, input, elements, signal)
}
