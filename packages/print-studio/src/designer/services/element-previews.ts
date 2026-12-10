import type { Component } from 'vue'

import { shallowReactive } from 'vue'

import type {
  ElementDefinition,
  ElementRegistry,
} from '../../core/element-registry'

interface PreviewRegistration {
  component: Component
}

const registries = new WeakMap<
  ElementRegistry,
  WeakMap<ElementDefinition, PreviewRegistration>
>()

function previewsFor(elements: ElementRegistry) {
  let previews = registries.get(elements)
  if (!previews) {
    previews = shallowReactive(
      new WeakMap<ElementDefinition, PreviewRegistration>(),
    )
    registries.set(elements, previews)
  }
  return previews
}

/** 按工作区和当前元素定义读取内部画布预览。 */
export function getElementPreview(
  elements: ElementRegistry,
  definition: ElementDefinition | undefined,
): Component | undefined {
  return definition && previewsFor(elements).get(definition)?.component
}

/** 为工作区的元素定义绑定预览，返回只释放本次绑定的函数。 */
export function registerElementPreview(
  elements: ElementRegistry,
  definition: ElementDefinition,
  component: Component,
): () => void {
  const previews = previewsFor(elements)
  if (previews.has(definition)) {
    return () => {}
  }
  const registration = { component }
  previews.set(definition, registration)
  return () => {
    if (previews.get(definition) === registration) {
      previews.delete(definition)
    }
  }
}
