import type { ElementRegistry } from '@/core/element-registry'

import { elementRegistry } from '@/core/element-registry'

const registries = new WeakMap<object, ElementRegistry>()

export function bindEditorElements(
  store: object,
  elements: ElementRegistry,
): void {
  registries.set(store, elements)
}

export function getEditorElements(store: object): ElementRegistry {
  return registries.get(store) ?? elementRegistry
}
