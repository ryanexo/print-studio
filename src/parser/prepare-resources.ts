import type { DataContext } from '@/core/data-context'
import type { ElementRegistry } from '@/core/element-registry'
import type { FontRequest, PrintFont } from '@/core/render/fonts'
import type { ElementNode, PageNode, PrintDocument } from '@/core/types'

import {
  createChildContext,
  resolveElementBindings,
  resolvePath,
  WarningCollector,
} from '@/core/data-context'
import { resolveDocumentTemplate } from '@/core/document-model'
import { createDocumentDataContext } from '@/core/document-variable-resolver'
import { reportElementFailure } from '@/core/render/element-warning'
import { prepareFonts } from '@/core/render/fonts'

function collectResourcePages(
  document: PrintDocument,
  onWarning?: (message: string) => void,
): Set<PageNode> {
  const pages = new Set(document.pages)
  for (const page of document.pages) {
    for (const pageNumber of [1, 2]) {
      try {
        const template = resolveDocumentTemplate(document, page, pageNumber)
        if (template) {
          pages.add(template.page)
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (onWarning) {
          onWarning(message)
        }
      }
    }
  }
  return pages
}

function resolveResourceContexts(
  document: PrintDocument,
  page: PageNode,
  node: ElementNode,
  context: DataContext,
  hasInput: boolean,
): DataContext[] {
  if (!hasInput) {
    return [context]
  }

  const group = document.repeatGroups?.find((candidate) => {
    return (
      candidate.pageId === page.id && candidate.elementIds.includes(node.id)
    )
  })
  if (!group) {
    return [context]
  }

  const items = resolvePath(context, group.collection)
  if (!Array.isArray(items)) {
    return []
  }

  return items.map((item, index) => {
    return createChildContext(context, {
      collectionPath: group.collection,
      index,
      item,
    })
  })
}

export function prepareResources(
  document: PrintDocument,
  input: Record<string, unknown> | undefined,
  elements: ElementRegistry,
  fonts: PrintFont[] = [],
  signal?: AbortSignal,
  onWarning?: (message: string) => void,
) {
  signal?.throwIfAborted()
  if (
    typeof globalThis.document === 'undefined' ||
    !globalThis.document.fonts
  ) {
    return undefined
  }

  const requests: FontRequest[] = []
  const context = createDocumentDataContext(input ?? {})
  context.elements = elements
  const warnings = new WarningCollector()

  for (const page of collectResourcePages(document, onWarning)) {
    for (const node of page.elements) {
      signal?.throwIfAborted()
      const collect = elements.get(node.type)?.getResources
      if (!node.visible || !collect) {
        continue
      }
      const contexts = resolveResourceContexts(
        document,
        page,
        node,
        context,
        input !== undefined,
      )
      for (const itemContext of contexts) {
        try {
          const resolved =
            input === undefined
              ? node
              : resolveElementBindings(node, itemContext, warnings)
          const resources = collect({ node: resolved, props: resolved.props })
          requests.push(...(resources.fonts ?? []))
        } catch (error) {
          signal?.throwIfAborted()
          reportElementFailure(node, error, onWarning)
        }
      }
    }
  }
  return requests.length > 0 ? prepareFonts(requests, fonts, signal) : undefined
}
