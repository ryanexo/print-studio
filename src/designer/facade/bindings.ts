import type { Designer } from '@/designer-types'

import type { EditorContext } from '../context/editor-context'

const contexts = new WeakMap<Designer, EditorContext>()
const disposers = new WeakMap<Designer, Set<() => void>>()

export function onDesignerDispose(
  studio: Designer,
  dispose: () => void,
): () => void {
  getDesignerContext(studio)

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

export function bindDesignerContext(
  studio: Designer,
  context: EditorContext,
): void {
  contexts.set(studio, context)
}

export function getDesignerContext(studio: Designer): EditorContext {
  const context = contexts.get(studio)
  if (!context) {
    throw new Error('Unknown designer instance')
  }
  context.store()
  return context
}

export function unbindDesignerContext(studio: Designer): void {
  const listeners = disposers.get(studio)

  disposers.delete(studio)

  for (const dispose of listeners ?? []) {
    dispose()
  }

  contexts.delete(studio)
}
