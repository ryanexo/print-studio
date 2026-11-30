import type { Designer } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'

/** 设计器门面与其编辑器上下文的关联记录。 */
const contexts = new WeakMap<Designer, EditorContext>()
/** 各门面的释放回调集合，unbind 时统一执行。 */
const disposers = new WeakMap<Designer, Set<() => void>>()

/**
 * 注册设计器释放时的清理回调；门面解绑（释放）时统一执行。
 *
 * @param studio - 设计器门面。
 * @param dispose - 释放时执行的回调。
 * @returns 取消注册函数。
 * @throws 门面未知（从未绑定上下文）时抛出错误。
 */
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

/** 建立设计器门面与编辑器上下文的关联，供视图挂载等流程反查上下文。 */
export function bindDesignerContext(
  studio: Designer,
  context: EditorContext,
): void {
  contexts.set(studio, context)
}

/** 取设计器门面对应的编辑器上下文；门面未绑定或已释放时抛出错误。 */
export function getDesignerContext(studio: Designer): EditorContext {
  const context = contexts.get(studio)
  if (!context) {
    throw new Error('Unknown designer instance')
  }
  context.store()
  return context
}

/** 解除门面与上下文的关联，并执行 `onDesignerDispose` 注册的全部清理回调。 */
export function unbindDesignerContext(studio: Designer): void {
  const listeners = disposers.get(studio)

  disposers.delete(studio)

  for (const dispose of listeners ?? []) {
    dispose()
  }

  contexts.delete(studio)
}
