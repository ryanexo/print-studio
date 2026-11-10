import { cloneDeep } from 'es-toolkit'

import { trans } from '@/locales/runtime'

import type { ElementRegistry } from './element-registry'
import type { ElementNode, PageTemplate, PrintDocument } from './types'

import {
  cloneElement,
  createId,
  findElement,
  getTemplatePages,
} from './document-model'
import { DesignerException } from './errors'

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

/** 复制内部资源并重新绑定引用，避免副本与原元素共享可编辑资源。也迁移旧版引用。 */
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
    if (
      source.id === target.id &&
      !original.owner &&
      !document.pages.some((page) => page.templateId === original.id) &&
      !document.templates?.some((item) => item.baseTemplateId === original.id)
    ) {
      original.owner = { elementId: target.id, purpose: reference.purpose }
      original.requiredElements = [
        { elementId: reference.elementId, type: source.type },
      ]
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

export function prunePageExtensions(
  document: PrintDocument,
  registry?: ElementRegistry,
): void {
  let removed: boolean
  do {
    const templates = document.templates ?? []
    document.templates = templates.filter((template) => {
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
    removed = document.templates.length !== templates.length
  } while (removed)
}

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
