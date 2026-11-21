import { computed, onScopeDispose, ref } from 'vue'

import type { ElementRegistry } from '@/core/element-registry'

import { useEditorContext } from './editor-context'

export function useElementRegistryQuery<T>(
  query: (elements: ElementRegistry) => T,
) {
  const ctx = useEditorContext()
  const revision = ref(0)
  const unsubscribe = ctx.events.on('elements:changed', () => {
    revision.value += 1
  })
  onScopeDispose(unsubscribe)

  return computed(() => {
    void revision.value
    return query(ctx.elements)
  })
}

export function useElementDefinition(getType: () => string | undefined) {
  return useElementRegistryQuery((elements) => {
    const type = getType()
    return type ? elements.get(type) : undefined
  })
}
