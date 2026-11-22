import type { ElementRegistry } from '@/core/element-registry'
import type { PrintDocument } from '@/core/types'

import { iterateElementContainers } from '@/core/document-model'
import {
  builtinDocumentVariables,
  documentVariableRegistry,
} from '@/core/document-variables'
import { elementRegistry } from '@/core/element-registry'
import { builtinElements } from '@/elements'

const elementManifest = new Map(
  builtinElements.map((definition) => {
    return [
      definition.type,
      {
        canExpand: definition.worker?.canExpand,
        canPaginate: definition.canPaginate,
        definition,
        getLayoutBounds: definition.getLayoutBounds,
        html: definition.worker?.html,
        measureSize: definition.measureSize,
        overflow: definition.overflow,
        paginate: definition.paginate,
        resolveBindings: definition.resolveBindings,
        toHtml: definition.toHtml,
        worker: definition.worker,
      },
    ]
  }),
)
const variableManifest = builtinDocumentVariables.map((definition) => {
  return { definition, resolve: definition.resolve }
})

export function getWorkerCapabilities(
  document: PrintDocument,
  expand: boolean,
  elements: ElementRegistry = elementRegistry,
): { expand: boolean; html: boolean } {
  const variables = documentVariableRegistry.list()
  if (
    variables.length !== variableManifest.length ||
    variableManifest.some(
      ({ definition, resolve }, index) =>
        variables[index] !== definition || definition.resolve !== resolve,
    )
  ) {
    return { expand: false, html: false }
  }

  let html = true
  for (const page of iterateElementContainers(document)) {
    for (const node of page.elements) {
      const definition = elements.get(node.type)
      const manifest = elementManifest.get(node.type)
      if (
        !definition ||
        !manifest ||
        (expand && definition.getLayoutBounds !== manifest.getLayoutBounds) ||
        definition.measureSize !== manifest.measureSize ||
        definition.paginate !== manifest.paginate ||
        definition.canPaginate !== manifest.canPaginate ||
        definition.overflow !== manifest.overflow ||
        definition.resolveBindings !== manifest.resolveBindings ||
        definition.toHtml !== manifest.toHtml ||
        definition.worker !== manifest.worker ||
        !definition.worker ||
        definition.worker.canExpand !== manifest.canExpand ||
        definition.worker.html !== manifest.html ||
        (expand && !definition.worker.canExpand(node))
      ) {
        return { expand: false, html: false }
      }
      html &&= definition.worker.html
    }
  }
  return { expand: true, html }
}
