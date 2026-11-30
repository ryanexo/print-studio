import {
  getCurrentScope,
  hasInjectionContext,
  inject,
  onScopeDispose,
} from 'vue'

import type { Designer, DesignerOptions } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'

import { createDesigner } from '../../create-designer'
import { EditorContextKey } from '../context/editor-runtime'
import { createDesignerFacade } from './designer-facade'

/** `useDesigner` 的选项：设计器配置叠加可注入的既有上下文。 */
export interface UseDesignerOptions extends DesignerOptions {
  /** 复用已有的编辑器上下文；缺省时优先继承组件树 provide 的上下文，否则自建。 */
  context?: EditorContext
}

/**
 * 在组件或组合式函数中获取设计器门面：优先基于 `options.context` 或组件树
 * provide 的上下文组装门面，否则创建独立设计器实例。组件卸载时自动释放
 * 本次创建的门面。
 *
 * @param options - 设计器配置项，见 {@link UseDesignerOptions}。
 * @returns 设计器门面。
 *
 * @example
 * ```ts
 * import { useDesigner } from '@printstack/print-studio/vue'
 *
 * const studio = useDesigner({ storage: false })
 * const dirty = computed(() => studio.document.dirty)
 * ```
 */
export function useDesigner(options: UseDesignerOptions = {}): Designer {
  const inherited = hasInjectionContext()
    ? inject(EditorContextKey, null)
    : null
  const context = options.context ?? inherited
  const studio = context
    ? createDesignerFacade(context, options)
    : createDesigner(options)
  if (getCurrentScope()) {
    onScopeDispose(studio.dispose)
  }
  return studio
}
