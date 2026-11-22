import type { Designer, DesignerOptions } from './designer-types'

import { createEditorRuntime } from './designer/context/editor-runtime'
import { createDesignerFacade } from './designer/facade/designer-facade'

/**
 * 创建设计器实例：集成方通过返回的门面对象操作文档与编辑能力。
 *
 * @param options - 设计器配置项，见 {@link DesignerOptions}。
 * @returns 设计器门面；调用 `mount()` 挂载可视化界面后即可编辑。
 * @throws 门面创建失败时释放已创建的运行时，并原样抛出错误。
 *
 * @example
 * ```ts
 * import { createDesigner } from '@printstack/print-studio'
 *
 * const designer = createDesigner({ initialDocument: myDocument })
 * await designer.mount({ container: document.body })
 * ```
 */
export function createDesigner(options: DesignerOptions = {}): Designer {
  const context = createEditorRuntime(options)

  try {
    return createDesignerFacade(context, options, () => context.dispose?.())
  } catch (error) {
    context.dispose?.()
    throw error
  }
}
