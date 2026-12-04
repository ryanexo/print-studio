import type { PrintDocument } from '@printstack/print-studio/core'

import { resolveDocumentTemplate } from '@printstack/print-studio/core'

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
