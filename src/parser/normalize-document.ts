import { cloneDeep } from 'es-toolkit'

import type { ElementRegistry } from '@/core/element-registry'
import type { ElementNode, PageNode, PrintDocument } from '@/core/types'

import { normalizeElementProps } from '@/core/element-props'
import { reportElementFailure } from '@/core/render/element-warning'

/** 在资源收集之前补全属性，不测量尺寸或改变页面与元素的标识。 */
export function normalizeDocument(
  document: PrintDocument,
  elements: ElementRegistry,
  onWarning: (message: string) => void,
): PrintDocument {
  function normalizePage(page: PageNode): PageNode {
    const nodes: ElementNode[] = []
    for (const node of page.elements) {
      const definition = elements.get(node.type)
      if (!definition) {
        nodes.push(node)
        continue
      }
      try {
        nodes.push({
          ...node,
          props: normalizeElementProps(definition, cloneDeep(node.props)),
        })
      } catch (error) {
        reportElementFailure(node, error, onWarning)
      }
    }
    return { ...page, elements: nodes }
  }

  return {
    ...document,
    pages: document.pages.map(normalizePage),
    templates: document.templates?.map((template) => {
      return {
        ...template,
        evenPage: template.evenPage
          ? normalizePage(template.evenPage)
          : undefined,
        page: normalizePage(template.page),
      }
    }),
  }
}
