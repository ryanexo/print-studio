import type { DesignStudio } from '@/studio-types'

import type { EditorContext } from '../context/editor-context'

const contexts = new WeakMap<DesignStudio, EditorContext>()

export function bindStudioContext(
  studio: DesignStudio,
  context: EditorContext,
): void {
  contexts.set(studio, context)
}

export function getStudioContext(studio: DesignStudio): EditorContext {
  const context = contexts.get(studio)
  if (!context) {
    throw new Error('Unknown print studio instance')
  }
  context.store()
  return context
}

export function unbindStudioContext(studio: DesignStudio): void {
  contexts.delete(studio)
}
