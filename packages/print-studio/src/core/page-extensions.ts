import { cloneDeep } from 'es-toolkit'

import type { ElementRegistry } from './element-registry'
import type { ElementNode, PageTemplate, PrintDocument } from './types'

import { trans } from '../locales/runtime'
import {
  cloneElement,
  createId,
  findElement,
  getTemplatePages,
} from './document-model'
import { DesignerException } from './errors'

/**
 * 从文档关系推导承载元素的角色，不依赖当前设计器编辑状态。
 * `node` 位于某个带所有者的内部模板页面中时，返回所有者元素（`source`）、
 * 其元素定义的页面扩展能力（`capability`）与用途（`purpose`）；
 * 普通元素返回 `undefined`。
 */
export function getPageExtensionContext(
  document: PrintDocument,
  node: ElementNode,
  registry: ElementRegistry,
) {
  const template = document.templates?.find((item) => {
    return (
      item.owner &&
      getTemplatePages(item).some((page) => {
        return page.elements.some((element) => element.id === node.id)
      })
    )
  })
  if (!template?.owner) {
    return undefined
  }
  const source = findElement(document, template.owner.elementId)?.node
  const capability = source && registry.get(source.type)?.pageExtensions
  const reference =
    source &&
    capability?.references(source).find((item) => {
      return (
        item.templateId === template.id &&
        item.elementId === node.id &&
        item.purpose === template.owner?.purpose
      )
    })
  if (!source || !capability || !reference) {
    return undefined
  }
  return { capability, purpose: reference.purpose, source }
}

/** 解析受管承载元素的实际数据节点（由能力声明的 `resolveTarget` 决定）；非承载元素返回自身。 */
export function resolvePageExtensionNode(
  document: PrintDocument,
  node: ElementNode,
  registry: ElementRegistry,
): ElementNode {
  const context = getPageExtensionContext(document, node, registry)
  return (
    context?.capability.resolveTarget?.(
      context.source,
      node,
      context.purpose,
    ) ?? node
  )
}

/** 使元素的页面扩展与文档一致：受管承载元素同步目标节点的数据，普通元素调用其能力声明的 `reconcile` 钩子。 */
export function reconcilePageExtensions(
  document: PrintDocument,
  node: ElementNode,
  registry: ElementRegistry,
): void {
  // 受管承载元素不能再持有自己的扩展资源。
  const resolved = resolvePageExtensionNode(document, node, registry)
  if (resolved !== node) {
    node.bindings = resolved.bindings
    node.props = resolved.props
    return
  }
  registry.get(node.type)?.pageExtensions?.reconcile?.(document, node)
}

/** 模板必需元素不允许移除、隐藏或改换类型，违反时抛出领域异常（code `'template.required-element'`）。 */
export function assertRequiredElementMutation(
  document: PrintDocument,
  node: ElementNode,
  patch?: Partial<ElementNode>,
): void {
  const required = document.templates
    ?.flatMap((template) => template.requiredElements ?? [])
    .find((item) => item.elementId === node.id)
  if (
    required &&
    (!patch ||
      (patch.id !== undefined && patch.id !== node.id) ||
      patch.visible === false ||
      (patch.type !== undefined && patch.type !== required.type))
  ) {
    throw new DesignerException(trans('core.pageExtensions.requiredElement'), {
      code: 'template.required-element',
    })
  }
}

/** 校验模板声明的必需元素在其页面中存在、可见且类型一致，否则抛出领域异常（code `'template.invalid-dependency'`）。 */
export function validateTemplateDependencies(template: PageTemplate): void {
  const elements = [
    template.page,
    ...(template.evenPage ? [template.evenPage] : []),
  ].flatMap((page) => page.elements)
  for (const dependency of template.requiredElements ?? []) {
    const node = elements.find((item) => item.id === dependency.elementId)
    if (!node || !node.visible || node.type !== dependency.type) {
      throw new DesignerException(
        trans('core.pageExtensions.invalidDependency', {
          elementId: dependency.elementId,
          templateName: template.name,
        }),
        { code: 'template.invalid-dependency' },
      )
    }
  }
}

/**
 * 复制元素的页面扩展：其引用的内部模板被克隆（id 与页内元素全部重新生成）
 * 并重新绑定到 `target`，避免副本与原元素共享可编辑资源；
 * 位于被克隆模板页内的承载元素只解绑引用，不重复复制。
 *
 * @param resources 被引用模板所在的文档，缺省为 `document`
 */
export function copyPageExtensions(
  document: PrintDocument,
  source: ElementNode,
  target: ElementNode,
  registry: ElementRegistry,
  resources: PrintDocument = document,
): void {
  const capability = registry.get(source.type)?.pageExtensions
  if (!capability) {
    return
  }
  for (const reference of capability.references(source)) {
    const original = resources.templates?.find(
      (item) => item.id === reference.templateId,
    )
    if (!original) {
      continue
    }
    if (
      getTemplatePages(original).some((page) =>
        page.elements.some((node) => node.id === source.id),
      )
    ) {
      capability.rebind(target, reference.purpose, '', '')
      continue
    }
    if (source.id === target.id && original.owner?.elementId === target.id) {
      continue
    }
    const template = cloneDeep(original)
    template.id = createId('template')
    template.builtin = false
    template.owner = { elementId: target.id, purpose: reference.purpose }
    const mapping = new Map<string, string>()
    template.page.id = template.id
    if (template.evenPage) {
      template.evenPage.id = template.id + '-even'
    }
    for (const page of [
      template.page,
      ...(template.evenPage ? [template.evenPage] : []),
    ]) {
      page.elements = page.elements.map((node) => {
        const copy = cloneElement(node)
        copy.id = createId('el')
        mapping.set(node.id, copy.id)
        for (const nested of registry
          .get(copy.type)
          ?.pageExtensions?.references(copy) ?? []) {
          if (nested.templateId === original.id) {
            registry
              .get(copy.type)
              ?.pageExtensions?.rebind(copy, nested.purpose, '', '')
          }
        }
        return copy
      })
    }
    const elementId = mapping.get(reference.elementId) ?? reference.elementId
    template.requiredElements = (
      original.requiredElements ?? [
        { elementId: reference.elementId, type: source.type },
      ]
    ).map((dependency) => {
      return {
        ...dependency,
        elementId: mapping.get(dependency.elementId) ?? dependency.elementId,
      }
    })
    document.templates ??= []
    document.templates.push(template)
    capability.rebind(target, reference.purpose, template.id, elementId)
  }
}

/** 清理孤儿内部模板：所有者元素缺失或元素能力未引用该模板时移除，重复执行直至稳定。 */
export function prunePageExtensions(
  document: PrintDocument,
  registry?: ElementRegistry,
): void {
  let removed: boolean
  do {
    const templates = document.templates ?? []
    const remainingTemplates = templates.filter((template) => {
      if (!template.owner) {
        return true
      }
      const owner = findElement(document, template.owner.elementId)?.node
      if (!owner) {
        return false
      }
      if (!registry) {
        return true
      }
      return (
        registry
          .get(owner.type)
          ?.pageExtensions?.references(owner)
          .some((reference) => reference.templateId === template.id) ?? false
      )
    })
    removed = remainingTemplates.length !== templates.length
    if (removed) {
      document.templates = remainingTemplates
    }
  } while (removed)
}

/** 校验元素的扩展引用与内部模板的所有者信息（所有者 id、用途、必需元素）一致，不一致时抛出领域异常（code `'template.owner-mismatch'`）。 */
export function assertPageExtensionReferences(
  document: PrintDocument,
  node: ElementNode,
  registry: ElementRegistry,
): void {
  for (const reference of registry
    .get(node.type)
    ?.pageExtensions?.references(node) ?? []) {
    const template = document.templates?.find(
      (item) => item.id === reference.templateId,
    )
    if (!template?.owner) {
      continue
    }
    if (
      template.owner.elementId !== node.id ||
      template.owner.purpose !== reference.purpose ||
      !template.requiredElements?.some(
        (item) => item.elementId === reference.elementId,
      )
    ) {
      throw new DesignerException(
        trans('core.pageExtensions.internalTemplate'),
        { code: 'template.owner-mismatch' },
      )
    }
  }
}
