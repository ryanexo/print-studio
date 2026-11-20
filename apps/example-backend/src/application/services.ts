import type { TemplateRecord } from '@printstack/example-contracts'

import type {
  ComponentCatalog,
  OrderRepository,
  TemplateRepository,
} from '../domain/repositories'

export class ApplicationError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
export interface ApplicationDependencies {
  components: ComponentCatalog
  createDefaultDocument: () => Record<string, unknown>
  createId: () => string
  now: () => string
  orders: OrderRepository
  templates: TemplateRepository
}

function isTemplatePage(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const page = value as Record<string, unknown>
  return (
    typeof page.id === 'string' &&
    page.id.length > 0 &&
    typeof page.width === 'number' &&
    Number.isFinite(page.width) &&
    page.width > 0 &&
    typeof page.height === 'number' &&
    Number.isFinite(page.height) &&
    page.height > 0 &&
    Array.isArray(page.elements)
  )
}

export function createApplication(dependencies: ApplicationDependencies) {
  function getTemplate(id: string): TemplateRecord {
    const template = dependencies.templates.find(id)
    if (!template) {
      throw new ApplicationError('模板不存在', 404)
    }
    return template
  }
  function validateTemplate(input: unknown): {
    description?: string
    document: Record<string, unknown>
    name: string
  } {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new ApplicationError('模板数据无效', 400)
    }
    const body = input as Record<string, unknown>
    if (
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      !body.document ||
      typeof body.document !== 'object' ||
      Array.isArray(body.document)
    ) {
      throw new ApplicationError('模板名称和模板文档不能为空', 400)
    }
    const document = body.document as Record<string, unknown>
    if (
      typeof document.version !== 'string' ||
      typeof document.name !== 'string' ||
      !Array.isArray(document.pages) ||
      document.pages.length === 0 ||
      !document.pages.every(isTemplatePage)
    ) {
      throw new ApplicationError('模板文档无效：必须包含有效页面', 400)
    }

    if (
      body.description !== undefined &&
      typeof body.description !== 'string'
    ) {
      throw new ApplicationError('模板描述无效', 400)
    }
    return {
      description: body.description,
      document,
      name: body.name.trim(),
    }
  }
  return {
    createTemplate(input: unknown) {
      const body = validateTemplate(input)
      const template: TemplateRecord = {
        ...body,
        description: body.description ?? '业务模板',
        id: dependencies.createId(),
        updatedAt: dependencies.now(),
      }
      dependencies.templates.save(template)
      return template
    },
    defaultTemplate(): TemplateRecord {
      return {
        description: '新建业务打印模板',
        document: dependencies.createDefaultDocument(),
        id: '',
        name: '未命名报工模板',
        updatedAt: '',
      }
    },
    deleteTemplate(id: string) {
      if (!dependencies.templates.remove(id)) {
        throw new ApplicationError('模板不存在', 404)
      }
    },
    getTemplate,
    listComponents() {
      return dependencies.components.list()
    },
    listOrders(keyword: string, status: string) {
      const term = keyword.trim().toLowerCase()
      const statusFilter = status.trim()

      return dependencies.orders.list().filter((order) => {
        const matchesKeyword =
          !term ||
          [
            order.orderNo,
            order.productName,
            order.workshop,
            order.productionLine,
            order.operator,
          ].some((value) => value.toLowerCase().includes(term))
        return (
          matchesKeyword && (!statusFilter || order.status === statusFilter)
        )
      })
    },
    listTemplates() {
      return dependencies.templates.list()
    },
    updateTemplate(id: string, input: unknown) {
      const existing = getTemplate(id)
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new ApplicationError('模板数据无效', 400)
      }
      const body = validateTemplate({ ...existing, ...input })
      const template: TemplateRecord = {
        ...existing,
        ...body,
        description: body.description ?? existing.description,
        updatedAt: dependencies.now(),
      }
      dependencies.templates.save(template)
      return template
    },
  }
}
export type Application = ReturnType<typeof createApplication>
