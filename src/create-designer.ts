import type { Designer, DesignerOptions } from './designer-types'

import { createEditorRuntime } from './designer/context/editor-runtime'
import { createDesignerFacade } from './designer/facade/designer-facade'

export function createDesigner(options: DesignerOptions = {}): Designer {
  // 不再注入默认 createDocument：无业务上下文时由 document-store
  // 回退打开内置欢迎模板（自洽、可直接试用），新建文档仍为种子文档。
  const context = createEditorRuntime(options)

  try {
    return createDesignerFacade(context, options, () => context.dispose?.())
  } catch (error) {
    context.dispose?.()
    throw error
  }
}
