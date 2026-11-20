export interface ProductionOrder {
  completedQty: number
  defectQty: number
  id: string
  operator: string
  orderNo: string
  plannedQty: number
  productionLine: string
  productName: string
  qrText: string
  reportDate: string
  status: string
  workshop: string
}

export interface TemplateSummary {
  description: string
  id: string
  name: string
  updatedAt: string
}

export interface TemplateRecord<
  Document = Record<string, unknown>,
> extends TemplateSummary {
  document: Document
}

export interface DesignerConfig {
  settings: { previewWithData: boolean }
  templateManifestUrl: string
}

export interface TemplateComponent {
  category: string
  description: string
  icon: string
  label: string
  type: string
}
