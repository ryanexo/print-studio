import type { PrintDocument } from '@printstack/print-studio'

import { createPrinter } from '@printstack/print-studio'

/** 判断页面或其实际应用的页面模板中是否存在可见元素。 */
export function hasVisibleElements(document: PrintDocument): boolean {
  const printer = createPrinter()
  try {
    return document.pages.some((page, index) => {
      if (page.elements.some(({ visible }) => visible !== false)) {
        return true
      }
      const template = printer.document.resolveTemplate(
        document,
        page,
        index + 1,
      )
      return (
        template?.page.elements.some(({ visible }) => visible !== false) ??
        false
      )
    })
  } finally {
    printer.dispose()
  }
}
