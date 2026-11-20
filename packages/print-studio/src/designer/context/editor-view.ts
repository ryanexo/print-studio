import type { EditorContext } from './editor-context'

interface EditorView {
  dispose(): void
  root(): HTMLElement | undefined
}

const views = new WeakMap<EditorContext, EditorView>()

export function bindEditorView(
  context: EditorContext,
  view: EditorView,
): () => void {
  if (views.has(context)) {
    throw new Error('A designer is already mounted for this editor context')
  }

  const previousRoot = context.root
  views.set(context, view)
  context.root = view.root
  return () => {
    if (views.get(context) === view) {
      views.delete(context)
      context.root = previousRoot
    }
  }
}

export function disposeEditorView(context: EditorContext): void {
  views.get(context)?.dispose()
}
