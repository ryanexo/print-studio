import type { PrintDocument } from '@printstack/print-studio'

export interface TemplateRecord {
  createdAt: string
  description: string
  document: PrintDocument
  id: string
  name: string
  updatedAt: string
}
