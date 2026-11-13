import type { DesignStudio, PrintStudioOptions } from './studio-types'

import { createEditorRuntime } from './designer/context/editor-runtime'
import { createStudioFacade } from './designer/facade/print-studio'

export function createPrintStudio(
  options: PrintStudioOptions = {},
): DesignStudio {
  // 不再注入默认 createDocument：无业务上下文时由 document-store
  // 回退打开内置欢迎模板（自洽、可直接试用），新建文档仍为种子文档。
  const context = createEditorRuntime(options)

  try {
    return createStudioFacade(context, options, () => context.dispose?.())
  } catch (error) {
    context.dispose?.()
    throw error
  }
}
