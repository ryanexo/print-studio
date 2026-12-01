import type { PrintDocument } from '@printstack/print-studio/core'

export interface PrintTemplate {
  createdAt: string
  description: string
  document: PrintDocument
  id: string
  name: string
  updatedAt: string
}

export type TemplateInput = Pick<
  PrintTemplate,
  'description' | 'document' | 'name'
>
