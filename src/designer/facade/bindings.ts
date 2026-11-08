import type { DesignStudio } from '@/studio-types'

import type { EditorContext } from '../context/editor-context'

const contexts = new WeakMap<DesignStudio, EditorContext>()
const disposers = new WeakMap<DesignStudio, Set<() => void>>()

export function onStudioDispose(
  studio: DesignStudio,
  dispose: () => void,
): () => void {
  getStudioContext(studio)

  let listeners = disposers.get(studio)

  if (!listeners) {
    listeners = new Set()
    disposers.set(studio, listeners)
  }

  listeners.add(dispose)

  return () => {
    listeners.delete(dispose)
  }
}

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
  const listeners = disposers.get(studio)

  disposers.delete(studio)

  for (const dispose of listeners ?? []) {
    dispose()
  }

  contexts.delete(studio)
}
