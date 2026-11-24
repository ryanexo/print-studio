import type {
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@printstack/print-protocol'

export type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@printstack/print-protocol'

/** 桌面界面正在处理的网页打印机选择。 */
export interface PrinterSelection {
  account: string
  id: string
  origin: string
  printers: PrinterInfo[]
}

/** 桌面客户端监听与来源限制。 */
export interface ConnectionConfig {
  allowedOrigins: string[]
  certificatePath: string
  host: string
  keyPath: string
  port: number
}

/** 客户端当前配置及已授权的平台。 */
export interface ServerInfo {
  config: ConnectionConfig
  connections: number
  lastHeartbeat: null | number
  pairing: null | { code: string; expiresAt: number }
  trusts: { account: string; createdAt: number; id: string; origin: string }[]
  url: string
}

/** 原生菜单分发给桌面工作区的操作。 */
export type MenuAction =
  | 'configuration'
  | 'connection'
  | 'designer'
  | 'history'
  | 'jobs'
  | 'logs'
  | 'open'
  | 'pairing'
  | 'print-settings'
  | 'printers'
  | 'queue'
  | 'reconnect'
  | 'test-page'

/** 宿主界面可以使用的桌面能力。 */
export interface DesktopApi {
  completePrinterSelection(id: string, name: null | string): Promise<boolean>
  configure(config: ConnectionConfig): Promise<ServerInfo>
  createPairing(): Promise<{ code: string; expiresAt: number }>
  getPrinterSelection(): Promise<null | PrinterSelection>
  listJobs(): Promise<PrintJob[]>
  listLogs(): Promise<string[]>
  listPrinters(): Promise<PrinterInfo[]>
  onMenuAction(listener: (action: MenuAction) => void): () => void
  onOpenDocument(listener: (content: string) => void): () => void
  onPrinterSelection(
    listener: (request: null | PrinterSelection) => void,
  ): () => void
  openDocument(): Promise<null | string>
  reconnect(): Promise<ServerInfo>
  removeJob(id: string): Promise<boolean>
  revokeTrust(id: string): Promise<void>
  saveDocument(document: string): Promise<boolean>
  serverInfo(): Promise<ServerInfo>
  submit(request: PrintRequest): Promise<PrintJob>
}

/** 窗口间共享的受限宿主接口。 */
declare global {
  interface Window {
    desktop: DesktopApi
  }
}
