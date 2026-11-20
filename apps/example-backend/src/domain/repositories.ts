import type {
  ProductionOrder,
  TemplateComponent,
  TemplateRecord,
} from '@printstack/example-contracts'

export interface OrderRepository {
  list(): ProductionOrder[]
}
export interface ComponentCatalog {
  list(): TemplateComponent[]
}
export interface TemplateRepository {
  find(id: string): TemplateRecord | undefined
  list(): TemplateRecord[]
  remove(id: string): boolean
  save(template: TemplateRecord): void
}
