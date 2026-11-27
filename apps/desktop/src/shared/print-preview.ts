import type { PrintPreviewData } from './contracts'

/** 预览窗口只可读取本次版面并确认提交。 */
export interface PrintPreviewApi {
  confirm(): Promise<void>
  fail(): Promise<void>
  getData(): Promise<PrintPreviewData>
}

declare global {
  interface Window {
    printPreview: PrintPreviewApi
  }
}
