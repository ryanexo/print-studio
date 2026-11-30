import type { ErrorRuntime } from '../../components/error-fallback/core'
import type { ElementRegistry } from '../../core/element-registry'

import { elementRegistry } from '../../core/element-registry'
import { getErrorRuntime } from '../plugins/error-handling'

const registries = new WeakMap<object, ElementRegistry>()
const errorRuntimes = new WeakMap<object, ErrorRuntime>()

export function bindEditorErrors(store: object, errors: ErrorRuntime): void {
  errorRuntimes.set(store, errors)
}

export function getEditorErrors(store: object): ErrorRuntime {
  return errorRuntimes.get(store) ?? getErrorRuntime()
}

export function bindEditorElements(
  store: object,
  elements: ElementRegistry,
): void {
  registries.set(store, elements)
}

export function getEditorElements(store: object): ElementRegistry {
  return registries.get(store) ?? elementRegistry
}
