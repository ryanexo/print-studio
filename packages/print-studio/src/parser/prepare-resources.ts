import type { DataContext } from '../core/data-context'
import type { ElementRegistry } from '../core/element-registry'
import type { FontRequest, PrintFont } from '../core/render/fonts'
import type { ElementNode, PageNode, PrintDocument } from '../core/types'

import {
  createChildContext,
  resolveElementBindings,
  resolvePath,
  WarningCollector,
} from '../core/data-context'
import { resolveDocumentTemplate } from '../core/document-model'
import { createDocumentDataContext } from '../core/document-variable-resolver'
import { reportElementFailure } from '../core/render/element-warning'
import { prepareFonts } from '../core/render/fonts'

/** 收集参与资源收集的页面：文档页面加上每个页面关联的页面模板页。 */
function collectResourcePages(
  document: PrintDocument,
  onWarning?: (message: string) => void,
): Set<PageNode> {
  const pages = new Set(document.pages)
  for (const page of document.pages) {
    for (const pageNumber of [1, 2]) {
      try {
        const template = resolveDocumentTemplate(document, page, pageNumber)
        if (template) {
          pages.add(template.page)
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (onWarning) {
          onWarning(message)
        }
      }
    }
  }
  return pages
}

/** 按循环区块展开元素的求值上下文：元素归属循环区块时为每个数组元素生成子上下文。 */
function resolveResourceContexts(
  document: PrintDocument,
  page: PageNode,
  node: ElementNode,
  context: DataContext,
  hasInput: boolean,
): DataContext[] {
  if (!hasInput) {
    return [context]
  }

  const group = document.repeatGroups?.find((candidate) => {
    return (
      candidate.pageId === page.id && candidate.elementIds.includes(node.id)
    )
  })
  if (!group) {
    return [context]
  }

  const items = resolvePath(context, group.collection)
  if (!Array.isArray(items)) {
    return []
  }

  return items.map((item, index) => {
    return createChildContext(context, {
      collectionPath: group.collection,
      index,
      item,
    })
  })
}

/**
 * 收集并准备渲染资源：遍历文档页面与页面模板中的可见元素，调用元素定义的
 * `getResources` 钩子汇总字体加载请求，再加载字体并返回内嵌 dataURL 的字体 CSS。
 *
 * 需要注入打印数据时先按循环区块展开元素再收集；单个元素收集失败时报告
 * 告警并继续其余元素。
 *
 * @param document - 已归一化的打印文档。
 * @param input - 打印数据；`undefined` 表示不展开数据绑定，按原始模板收集。
 * @param elements - 元素注册表，用于查找元素定义的 `getResources` 钩子。
 * @param fonts - 宿主提供的自定义打印字体。
 * @param signal - 取消信号；中止后停止收集与加载。
 * @param onWarning - 收集失败的告警出口。
 * @returns 字体 CSS 与释放函数；无字体环境或无字体请求时返回 `undefined`。
 */
export function prepareResources(
  document: PrintDocument,
  input: Record<string, unknown> | undefined,
  elements: ElementRegistry,
  fonts: PrintFont[] = [],
  signal?: AbortSignal,
  onWarning?: (message: string) => void,
) {
  signal?.throwIfAborted()
  if (
    typeof globalThis.document === 'undefined' ||
    !globalThis.document.fonts
  ) {
    return undefined
  }

  const requests: FontRequest[] = []
  const context = createDocumentDataContext(input ?? {})
  context.elements = elements
  const warnings = new WarningCollector()

  for (const page of collectResourcePages(document, onWarning)) {
    for (const node of page.elements) {
      signal?.throwIfAborted()
      const collect = elements.get(node.type)?.getResources
      if (!node.visible || !collect) {
        continue
      }
      const contexts = resolveResourceContexts(
        document,
        page,
        node,
        context,
        input !== undefined,
      )
      for (const itemContext of contexts) {
        try {
          const resolved =
            input === undefined
              ? node
              : resolveElementBindings(node, itemContext, warnings)
          const resources = collect({ node: resolved, props: resolved.props })
          for (const font of resources.fonts ?? []) {
            requests.push(font)
          }
        } catch (error) {
          signal?.throwIfAborted()
          reportElementFailure(node, error, onWarning)
        }
      }
    }
  }
  return requests.length > 0 ? prepareFonts(requests, fonts, signal) : undefined
}
