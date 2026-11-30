import { useDesigner } from '@printstack/print-studio/vue'

export function createSharedWorkspace() {
  const studio = useDesigner({ storage: false, defaultElementType: 'text' })

  function dispose() {
    studio.dispose()
  }

  return { studio, dispose }
}
