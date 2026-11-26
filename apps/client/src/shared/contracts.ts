import type {
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@printstack/print-protocol'

import type { InteractionApi, InteractionPageApi } from './interaction'
import type { DesktopThemeMode, PrintPreferences } from './preferences'

export type { PrintPreferences } from './preferences'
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

/** 桌面菜单分发给工作区的操作。 */
export type MenuAction =
  | 'configuration'
  | 'connection'
  | 'history'
  | 'jobs'
  | 'logs'
  | 'pairing'
  | 'print-settings'
  | 'printers'
  | 'queue'
  | 'reconnect'
  | 'test-page'

/** 自定义窗口使用的宿主状态。 */
export interface DesktopShellState {
  developer: boolean
  maximized: boolean
  version: string
}

/** 待用户确认的网页连接请求。 */
export interface PairingApproval {
  account: string
  id: string
  origin: string
}

/** 主窗口请求显示的原生模态对话框。 */
export type DesktopDialogOpenRequest =
  | {
      cancelLabel?: string
      confirmLabel?: string
      defaultValue?: string
      height?: number
      id: string
      kind: 'prompt'
      message?: string
      placeholder?: string
      title: string
      width?: number
    }
  | {
      cancelLabel?: string
      confirmLabel?: string
      height?: number
      id: string
      kind: 'notice'
      message: string
      title: string
      width?: number
    }
  | {
      id: string
      kind: 'pairing' | 'printer'
      requestId: string
      title: string
    }

/** 模态窗口展示的内容及其关联请求。 */
export type DesktopDialogRequest =
  | Extract<DesktopDialogOpenRequest, { kind: 'notice' | 'prompt' }>
  | { id: string; kind: 'pairing'; request: PairingApproval; title: string }
  | { id: string; kind: 'printer'; request: PrinterSelection; title: string }

/** 模态窗口的确认结果；关闭或取消时为 null。 */
export type DesktopDialogResult = null | string | true

/** 模态窗口可使用的受限宿主能力。 */
export interface DesktopDialogApi {
  complete(result: DesktopDialogResult): void
  getRequest(): Promise<DesktopDialogRequest>
}

/** 窗口和文本编辑操作。 */
export type WindowAction =
  | 'close'
  | 'confirm-close'
  | 'copy'
  | 'cut'
  | 'devtools'
  | 'maximize'
  | 'minimize'
  | 'paste'
  | 'quit'
  | 'selectAll'

/** 工作区可执行的任务操作。 */
export type JobAction =
  'cancel' | 'pause' | 'remove' | 'reprint' | 'resume' | 'retry'

/** 重印时可覆盖的参数。 */
export interface JobOverrides {
  copies?: number
  printerName?: string
}

/** 不含原始打印内容的工作区任务快照。 */
export interface DesktopJob extends PrintJob {
  cancelPending?: boolean
  canReprint?: boolean
  copies?: number
  events?: {
    at: number
    state: 'cancelPending' | 'paused' | 'resumed' | PrintJob['status']
  }[]
  format?: 'html' | 'pdf' | 'template'
  name?: string
  options?: PrintRequest['options']
  pages?: number
  paused?: boolean
  previousJobId?: string
}

/** 宿主界面可以使用的桌面能力。 */
export interface DesktopApi {
  actOnJob(
    action: JobAction,
    id: string,
    overrides?: JobOverrides,
  ): Promise<boolean>
  completePairingApproval(id: string, approved: boolean): Promise<boolean>
  completePrinterSelection(id: string, name: null | string): Promise<boolean>
  /** 保存监听配置；失败时返回 null，详细原因写入诊断日志。 */
  configure(config: ConnectionConfig): Promise<null | ServerInfo>
  createPairing(): Promise<{ code: string; expiresAt: number }>
  getPairingApproval(): Promise<null | PairingApproval>
  getPrinterSelection(): Promise<null | PrinterSelection>
  getPrintPreferences(): Promise<PrintPreferences>
  listJobs(): Promise<DesktopJob[]>
  listLogs(): Promise<string[]>
  /** `refresh` 为 `true` 时穿透打印机列表缓存。 */
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
  onJobsChanged(listener: () => void): () => void
  onPairingApproval(
    listener: (request: null | PairingApproval) => void,
  ): () => void
  onPrinterSelection(
    listener: (request: null | PrinterSelection) => void,
  ): () => void
  onServerChanged(listener: () => void): () => void
  reconnect(): Promise<ServerInfo>
  removeJob(id: string): Promise<boolean>
  revokeTrust(id: string): Promise<void>
  /** 选择单个 TLS 文件；取消时返回 null。 */
  selectTlsFile(): Promise<null | string>
  serverInfo(): Promise<ServerInfo>
  setPrintPreferences(value: PrintPreferences): Promise<PrintPreferences>
  setTheme(mode: DesktopThemeMode): Promise<void>
  submit(request: PrintRequest): Promise<PrintJob>
}

/** 窗口间共享的受限宿主接口。 */
declare global {
  interface Window {
    desktop: DesktopApi
    desktopDialog: DesktopDialogApi
    interaction: InteractionApi
    interactionPage: InteractionPageApi
  }
}
