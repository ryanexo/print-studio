import { trans } from '@/locales/runtime'

import type {
  SFormSchema,
  SFormSchemaItem,
  SFormSchemaNode,
  SFormValues,
} from './types'

import { reportError } from './diagnostics'
import { isGroupSchemaNode } from './utils'

export function resolveNodeId(node: SFormSchemaNode): string {
  if (isGroupSchemaNode(node)) {
    return node.id
  }
  return node.id ?? node.field
}

export function resolveHidden(
  node: SFormSchemaNode,
  values: SFormValues,
): boolean {
  if (typeof node.hidden === 'function') {
    return node.hidden({ values })
  }
  return Boolean(node.hidden)
}

export function* walkSchema(schema: SFormSchema): Generator<SFormSchemaNode> {
  for (const node of schema) {
    yield node
    if (isGroupSchemaNode(node)) {
      yield* walkSchema(node.group.children)
    }
  }
}

export function checkSchemaIds(schema: SFormSchema): void {
  const seen = new Set<string>()
  for (const node of walkSchema(schema)) {
    const id = resolveNodeId(node)
    if (seen.has(id)) {
      reportError(
        trans('components.schema.duplicateElementId', { elementId: id }),
      )
    }
    seen.add(id)
  }
}

export function buildSchemaIndex(schema: SFormSchema): {
  dependents: Map<string, Set<string>>
  items: Map<string, SFormSchemaItem>
} {
  const items = new Map<string, SFormSchemaItem>()
  const dependents = new Map<string, Set<string>>()
  for (const node of walkSchema(schema)) {
    if (isGroupSchemaNode(node)) {
      continue
    }

    items.set(node.field, node)
    for (const upstream of node.dependencies ?? []) {
      let dependentSet = dependents.get(upstream)
      if (!dependentSet) {
        dependentSet = new Set()
        dependents.set(upstream, dependentSet)
      }
      dependentSet.add(node.field)
    }
  }

  return { dependents, items }
}
