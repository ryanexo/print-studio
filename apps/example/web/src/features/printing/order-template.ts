import type { PrintDocument } from '@printstack/print-studio/core'

import {
  createSeedDocument,
  resolveDocumentTemplate,
} from '@printstack/print-studio/core'

/** 创建可直接持久化的空白文档。 */
export function createBlankTemplate(): PrintDocument {
  return createSeedDocument()
}

/** 判断页面或其实际应用的页面模板中是否存在可见元素。 */
export function hasVisibleElements(document: PrintDocument): boolean {
  return document.pages.some((page, index) => {
    if (page.elements.some(({ visible }) => visible !== false)) {
      return true
    }
    const template = resolveDocumentTemplate(document, page, index + 1)
    return (
      template?.page.elements.some(({ visible }) => visible !== false) ?? false
    )
  })
}
