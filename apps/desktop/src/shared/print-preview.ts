import type {
  PrinterInfo,
  PrintWindowData,
  PrintWindowSettings,
  PrintWindowUpdate,
} from './contracts'
import type { InteractionPageApi } from './interaction'

/** 打印窗口的当前会话和自身标题栏操作。 */
export interface PrintPreviewApi extends Pick<
  InteractionPageApi,
  'action' | 'onState'
> {
  confirm(): Promise<void>
  fail(): Promise<void>
  getData(): Promise<PrintWindowData>
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
  openPrinterPreferences(printerName: string): Promise<void>
  update(settings: PrintWindowSettings): Promise<PrintWindowUpdate>
}

declare global {
  interface Window {
    printPreview: PrintPreviewApi
  }
}
