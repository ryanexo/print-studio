import type { EditorContext } from './editor-context'

/** 设计器视图的最小契约：可释放资源并提供根元素。 */
interface EditorView {
  classPrefix: string
  dispose(): void
  root(): HTMLElement | undefined
}

/** 上下文与已挂载视图的关联记录，用于防止重复挂载。 */
const views = new WeakMap<EditorContext['store'], EditorView>()

/** 返回上下文当前视图的类名前缀。 */
export function getEditorViewClassPrefix(
  context: EditorContext,
): string | undefined {
  return views.get(context.store)?.classPrefix
}

/**
 * 将视图绑定到编辑器上下文：登记视图并让 `context.root()` 指向视图根元素。
 * 同一上下文同时只允许一个视图。
 *
 * @param context - 编辑器上下文。
 * @param view - 待绑定的视图。
 * @returns 解绑函数；调用后移除关联并恢复原 `root()`，仅当视图仍是当前绑定时生效。
 * @throws 该上下文已绑定视图时抛出错误。
 */
export function bindEditorView(
  context: EditorContext,
  view: EditorView,
): () => void {
  if (views.has(context.store)) {
    throw new Error('A designer is already mounted for this editor context')
  }

  const previousRoot = context.root
  views.set(context.store, view)
  context.root = view.root
  return () => {
    if (views.get(context.store) === view) {
      views.delete(context.store)
      context.root = previousRoot
    }
  }
}

/** 释放上下文当前绑定的视图；未绑定视图时无操作。 */
export function disposeEditorView(context: EditorContext): void {
  views.get(context.store)?.dispose()
}
