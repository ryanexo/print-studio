import { computed, onScopeDispose, ref } from 'vue'

import { useEditorContext } from './editor-context'

export function useElementDefinition(getType: () => string | undefined) {
  const ctx = useEditorContext()
  const revision = ref(0)
  const unsubscribe = ctx.events.on('elements:changed', () => {
    revision.value += 1
  })
  onScopeDispose(unsubscribe)

  return computed(() => {
    void revision.value
    const type = getType()
    return type ? ctx.elements.get(type) : undefined
  })
}
