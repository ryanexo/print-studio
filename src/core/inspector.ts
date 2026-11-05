import type { ElementNode, InspectorBinding, InspectorField } from './types'

import { containsExpression } from './data-context'

export function readInspectorValue(
  node: ElementNode,
  field: InspectorField,
): unknown {
  return field.value ? field.value.get(node) : node.props[field.key]
}

export const expressionBinding: Required<
  Pick<InspectorBinding, 'isBound' | 'read' | 'write'>
> = {
  isBound(node, field) {
    return containsExpression(readInspectorValue(node, field))
  },
  read(node, field) {
    const value = readInspectorValue(node, field)
    if (typeof value !== 'string') {
      return ''
    }
    const match = value.match(/\{\{\s*([^{}]+?)\s*\}\}/)
    return match ? match[1].split('|')[0].trim() : ''
  },
  write(node, field, path, mode) {
    const current = readInspectorValue(node, field)
    const prefix =
      mode === 'append' && typeof current === 'string' ? current : ''
    const value = `${prefix}{{ ${path} }}`
    if (field.value) {
      return field.value.set(node, value)
    }
    return { props: { ...node.props, [field.key]: value } }
  },
}

export function propertyBinding(
  mode: 'collection' | 'field',
): InspectorBinding {
  return {
    isBound(node, field) {
      return Boolean(node.bindings?.[field.key])
    },
    mode,
    read(node, field) {
      return node.bindings?.[field.key] ?? ''
    },
    write(node, field, path) {
      return { bindings: { ...node.bindings, [field.key]: path } }
    },
  }
}
