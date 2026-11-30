import { cloneDeep } from 'es-toolkit'

import type { ElementRegistry } from '../core/element-registry'
import type { ElementNode, PageNode, PrintDocument } from '../core/types'

import { normalizeElementProps } from '../core/element-props'
import { reportElementFailure } from '../core/render/element-warning'

/**
 * 输出前的文档归一化：按元素定义的默认值补全页面与页面模板中每个元素的属性。
 *
 * 资源收集与解析之前调用；不测量尺寸，也不改变页面与元素的标识。
 * 未注册类型的元素原样保留；单个元素归一化失败时报告告警并跳过该元素。
 *
 * @param document - 待归一化的打印文档。
 * @param elements - 元素注册表，用于按类型查找元素定义。
 * @param onWarning - 归一化失败的告警出口。
 * @returns 归一化后的文档副本。
 */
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
