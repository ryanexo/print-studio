import { createEditorContext, usePrintStudio } from 'print-studio/vue'

export function createSharedWorkspace() {
  const context = createEditorContext({ storage: false })
  const studio = usePrintStudio({ context, defaultElementType: 'text' })

  function dispose() {
    studio.dispose()
    context.dispose?.()
  }

  return { context, studio, dispose }
}
