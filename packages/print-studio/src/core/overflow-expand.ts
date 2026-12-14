import type { DataContext, WarningCollector } from './data-context'
import type { ElementOverflowResult } from './element-registry'
import type { ElementNode, PageNode, PrintDocument } from './types'

import { trans } from '../locales/runtime'
import { resolveElementNode } from './data-context'
import {
  cloneElement,
  createId,
  NO_TEMPLATE_ID,
  resolveDocumentPageLayout,
  resolveTemplateBackground,
  resolveTemplateInheritance,
} from './document-model'
import {
  paginateElement,
  resolveElementRegistry,
  SKIP_ELEMENT,
} from './element-registry'
import { DesignerException } from './errors'
import {
  resolvePageExtensionNode,
  validateTemplateDependencies,
} from './page-extensions'
import { elementFailureWarning } from './render/element-warning'

/**
 * 预处理页面的溢出元素：对声明 overflow 能力的可见元素（如跨页长表格）解析绑定后
 * 执行该能力，把延续内容请求物化为续排页。
 *
 * 返回替换后的页面（溢出元素换为本页输出节点）、续排页列表，
 * 以及优先复用已解析节点的 resolveNode。
 */
export function preparePageOverflow(
  document: PrintDocument,
  page: PageNode,
  context: DataContext,
  warnings: WarningCollector,
  deferPreviewMeasure = false,
): {
  continuations: PageNode[]
  page: PageNode
  resolveNode: (node: ElementNode) => ElementNode
} {
  const registry = resolveElementRegistry(context)
  const continuations: PageNode[] = []
  const resolvedNodes = new Map<string, ElementNode>()
  const memberIds = new Set(
    [...(document.repeatGroups ?? []), ...(document.followBlocks ?? [])]
      .filter((group) => group.pageId === page.id)
      .flatMap((group) => group.elementIds),
  )
  const elements = page.elements.map((source) => {
    const overflow = registry.get(source.type)?.overflow
    if (!source.visible || !overflow || memberIds.has(source.id)) {
      return source
    }
    const resolved = resolveElementNode(
      cloneElement(source),
      context,
      warnings,
      'render',
      deferPreviewMeasure,
    )
    try {
      const result = overflow({
        node: resolved,
        page: resolveDocumentPageLayout(document, page),
        warnings,
      })
      if (!result) {
        resolvedNodes.set(source.id, resolved)
        return source
      }
      continuations.push(
        ...expandContinuation(document, result, context, warnings),
      )
      resolvedNodes.set(source.id, result.node)
      return result.node
    } catch (error) {
      warnings.add(elementFailureWarning(source, error))
      resolvedNodes.set(source.id, resolved)
      return source
    }
  })
  return {
    continuations,
    page: { ...page, elements },
    resolveNode(node) {
      return (
        resolvedNodes.get(node.id) ??
        resolveElementNode(
          node,
          context,
          warnings,
          'render',
          deferPreviewMeasure && !memberIds.has(node.id),
        )
      )
    },
  }
}

/**
 * 按延续内容请求展开续排页：以请求指定的页面模板为底版，由目标元素承接溢出内容
 * 并切片，逐块生成续排页（每页含模板公共元素与一块溢出内容）。
 */
function expandContinuation(
  document: PrintDocument,
  result: ElementOverflowResult,
  context: DataContext,
  warnings: WarningCollector,
): PageNode[] {
  const request = result.continuation
  const template = document.templates?.find(
    (item) => item.id === request.templateId,
  )
  if (!template) {
    throw new DesignerException(trans('core.overflow.invalidLayout'), {
      code: 'overflow.invalid-layout',
    })
  }
  if (template.owner && template.owner.elementId !== result.node.id) {
    throw new DesignerException(trans('core.pageExtensions.internalTemplate'), {
      code: 'template.owner-mismatch',
    })
  }
  validateTemplateDependencies(template)
  const resolvedTemplate = resolveTemplateInheritance(document, template)
  const layout = resolvedTemplate.page
  const target = layout.elements.find((node) => node.id === request.elementId)
  if (!target || !target.visible) {
    throw new DesignerException(trans('core.overflow.invalidTarget'), {
      code: 'overflow.invalid-target',
    })
  }
  const registry = resolveElementRegistry(context)
  const extensionTarget = resolvePageExtensionNode(document, target, registry)
  const resolved = resolveElementNode(
    cloneElement(extensionTarget),
    context,
    warnings,
  )
  if (!resolved.visible) {
    throw new DesignerException(trans('core.overflow.invalidTarget'), {
      code: 'overflow.invalid-target',
    })
  }
  const node = request.prepare(resolved)
  const size = registry
    .get(node.type)
    ?.measureSize?.({ node, props: node.props })
  Object.assign(node, size)
  const chunks = paginateElement(registry, {
    constrainToDesignHeight: true,
    getPage: () => layout,
    node,
    page: layout,
    props: node.props,
    warnings,
  })
  if (chunks === SKIP_ELEMENT) {
    return []
  }
  const content = layout.elements.filter((item) => item.id !== target.id)
  return (
    chunks ?? [{ height: node.height, props: node.props, y: node.y }]
  ).map((chunk, index) => {
    return {
      ...layout,
      background: resolveTemplateBackground(resolvedTemplate),
      elements: [
        ...content.map((item) => {
          const copy = resolveElementNode(cloneElement(item), context, warnings)
          copy.id = createId('el')
          return copy
        }),
        {
          ...node,
          bindings: undefined,
          height: chunk.height,
          id: createId('el'),
          props: chunk.props,
          y: chunk.y ?? node.y,
        },
      ],
      guides: [],
      id: createId('page'),
      name: template.name + ' · ' + (index + 1),
      templateId: NO_TEMPLATE_ID,
    }
  })
}
