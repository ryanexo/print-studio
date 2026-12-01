import {
  createBuiltinElementRegistry,
  deserializeDocument,
} from '@printstack/print-studio/core'
import { randomUUID } from 'node:crypto'

import type { PrintTemplate, TemplateInput } from './types'

import { HttpError } from '../shared/http'

export interface TemplateRepository {
  delete(id: string): boolean
  find(id: string): PrintTemplate | undefined
  list(): PrintTemplate[]
  save(template: PrintTemplate): void
}

export function createTemplateRepository(
  initial: (Omit<PrintTemplate, 'document'> & { document: unknown })[] = [],
): TemplateRepository {
  const templates = new Map(
    initial.map(({ document, ...template }) => [
      template.id,
      { ...template, document: readDocument(document) },
    ]),
  )
  return {
    delete: (id) => templates.delete(id),
    find: (id) => {
      const template = templates.get(id)
      return template && structuredClone(template)
    },
    list: () => structuredClone([...templates.values()]),
    save: (template) => {
      templates.set(template.id, structuredClone(template))
    },
  }
}

const elements = createBuiltinElementRegistry()

/** 按 Studio 的文档契约读取模板，不接受无法渲染的未知元素。 */
function readDocument(input: unknown) {
  const { document, skippedTypes } = deserializeDocument(input, elements)
  if (skippedTypes.length) {
    throw new Error('Unsupported template elements')
  }
  return document
}

function validate(input: unknown): TemplateInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new HttpError(400, '模板内容必须为对象')
  const value = input as Record<string, unknown>
  if (
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.trim().length > 100
  )
    throw new HttpError(400, '模板名称必须为 1 至 100 个字符')
  if (
    value.description !== undefined &&
    (typeof value.description !== 'string' || value.description.length > 500)
  )
    throw new HttpError(400, '模板说明不能超过 500 个字符')
  try {
    return {
      description: value.description?.trim() ?? '',
      document: readDocument(value.document),
      name: value.name.trim(),
    }
  } catch {
    throw new HttpError(400, '模板文档无效或包含不支持的元素')
  }
}

export function createTemplateService(repository: TemplateRepository) {
  const find = (id: string) => {
    const template = repository.find(id)
    if (!template) throw new HttpError(404, '打印模板不存在')
    return template
  }
  return {
    create(body: unknown) {
      const now = new Date().toISOString()
      const template: PrintTemplate = {
        ...validate(body),
        createdAt: now,
        id: randomUUID(),
        updatedAt: now,
      }
      repository.save(template)
      return template
    },
    delete(id: string) {
      find(id)
      repository.delete(id)
    },
    find,
    list: () =>
      repository.list().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    update(id: string, body: unknown) {
      const previous = find(id)
      const template: PrintTemplate = {
        ...previous,
        ...validate(body),
        updatedAt: new Date().toISOString(),
      }
      repository.save(template)
      return template
    },
  }
}
