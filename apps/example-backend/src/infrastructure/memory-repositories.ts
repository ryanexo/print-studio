import type { TemplateRecord } from '@printstack/example-contracts'

import type {
  ComponentCatalog,
  OrderRepository,
  TemplateRepository,
} from '../domain/repositories'

import {
  createProductionLabelTemplate,
  createQualityCardTemplate,
  createReportTemplate,
  sampleOrders,
  templateComponents,
} from './demo-data'

export function createMemoryRepositories(): {
  components: ComponentCatalog
  orders: OrderRepository
  templates: TemplateRepository
} {
  const templates: TemplateRecord[] = [
    {
      description: '每页一条报工记录，包含二维码、数量摘要和生产信息。',
      document: createReportTemplate(),
      id: 'template-production-report',
      name: '工厂生产报工单',
      updatedAt: '2026-11-20 09:00',
    },
    {
      description: '100 × 70 mm 流转标签，展示产品、产线、数量与记录二维码。',
      document: createProductionLabelTemplate(),
      id: 'template-production-label',
      name: '生产流转标签',
      updatedAt: '2026-11-20 09:00',
    },
    {
      description: 'A5 质量记录卡，展示计划、完成和不良数量，并预留复核签名。',
      document: createQualityCardTemplate(),
      id: 'template-quality-card',
      name: '生产质量记录卡',
      updatedAt: '2026-11-20 09:00',
    },
  ]
  return {
    components: { list: () => structuredClone(templateComponents) },
    orders: { list: () => structuredClone(sampleOrders) },
    templates: {
      find(id) {
        return structuredClone(templates.find((item) => item.id === id))
      },
      list() {
        return structuredClone(templates)
      },
      remove(id) {
        const index = templates.findIndex((item) => item.id === id)
        if (index < 0) {
          return false
        }
        templates.splice(index, 1)
        return true
      },
      save(template) {
        const index = templates.findIndex((item) => item.id === template.id)
        if (index < 0) {
          templates.unshift(structuredClone(template))
          return
        }
        templates[index] = structuredClone(template)
      },
    },
  }
}
