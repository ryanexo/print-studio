import { createEditorContext, useDesigner } from '@printstack/print-studio/vue'

export function createSharedWorkspace() {
  const context = createEditorContext({ storage: false })
  const studio = useDesigner({ context, defaultElementType: 'text' })

  function dispose() {
    studio.dispose()
    context.dispose?.()
  }

  return { context, studio, dispose }
}
