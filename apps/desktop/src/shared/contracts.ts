import type {
  PrinterInfo,
  PrintJob,
  PrintRequest,
  PrintSettings,
} from '@printstack/print-client/contracts'

import type { InteractionApi, InteractionPageApi } from './interaction'
import type {
  DesktopThemeMode,
  GeneralPreferenceChange,
  GeneralPreferences,
  PrintPreferences,
} from './preferences'

export type { PrintPreferences } from './preferences'
export type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@printstack/print-client/contracts'

/** 预览窗口读取的独立打印产物及参数，不包含原始输入。 */
export interface PrintPreviewData {
  copies: number
  pdf: string
  printerName: string
  settings?: PrintSettings
}

/** 工作区内预览结果；确认标识绑定到主进程中的排版产物。 */
export type PreparedPrintPreview =
  | { error: 'busy' | 'pages' | 'render' }
  | { id: string; preview: PrintPreviewData; warnings: string[] }

/** 桌面界面正在处理的网页打印机选择。 */
export interface PrinterSelection {
  account: string
  id: string
  origin: string
  printers: PrinterInfo[]
}

/** 监听地址和端口，不包含 TLS 文件或网页来源。 */
export interface ListenerAddress {
  host: string
  port: number
}

/** 桌面展示给网页用户的一次性配对码。 */
export interface PairingCodeInfo {
  code: string
  expiresAt: number
}

/** 网页首次连接的授权方式。 */
export type PairingMode = 'approval' | 'code'

/** 桌面客户端监听与来源限制。 */
export interface ConnectionConfig extends ListenerAddress {
  allowedOrigins: string[]
  certificatePath: string
  keyPath: string
  /** `code` 时网页必须携带桌面生成的配对码，`approval` 时直接弹窗确认。 */
  pairingMode: PairingMode
  tlsEnabled: boolean
}

/** 客户端当前配置及已授权的平台。 */
export interface ServerInfo {
  config: ConnectionConfig
  connections: number
  /** 当前有效的配对码；未生成或已过期时为 `null`。 */
  pairing: null | PairingCodeInfo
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

/** 快速打印弹层引用的本次模板。 */
export interface QuickPrintTemplateRef {
  document: NonNullable<PrintRequest['document']>
  name: string
}

/** 工作区模态弹层的内容与请求标识。 */
export type DesktopDialogRequest =
  | { address: ListenerAddress; id: string; kind: 'listener' }
  | {
      cancelLabel?: string
      confirmLabel?: string
      confirmTheme?: 'danger'
      id: string
      kind: 'notice'
      message: string
      title: string
    }
  | {
      cancelLabel?: string
      confirmLabel?: string
      defaultValue?: string
      id: string
      kind: 'prompt'
      message?: string
      placeholder?: string
      title: string
    }
  | { id: string; kind: 'pairing'; request: PairingApproval }
  | { id: string; kind: 'printer'; request: PrinterSelection }
  | {
      id: string
      kind: 'quick-print'
      request: {
        discardPreview(id: string): Promise<void>
        prepare(request: PrintRequest): Promise<PreparedPrintPreview>
        printerName: string
        printers: PrinterInfo[]
        printersStatus: 'loading' | 'ready' | 'unavailable'
        refreshPrinters(): Promise<{
          printers: PrinterInfo[]
          printersStatus: 'loading' | 'ready' | 'unavailable'
        }>
        submit(request: PrintRequest, previewId?: string): Promise<PrintJob>
        template: QuickPrintTemplateRef
      }
    }

/** 模态窗口的确认结果；关闭或取消时为 null。 */
export type DesktopDialogResult = ListenerAddress | null | string | true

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

/** 基于已保存快照重新提交任务的操作。 */
export type JobResubmitAction = 'reprint' | 'retry'

/** 通过 `jobs:action` 执行的状态操作；重新提交使用 `jobs:reprint`。 */
export type JobStateAction = Exclude<JobAction, JobResubmitAction>

/** 重印时可覆盖的参数。 */
export interface JobOverrides {
  copies?: number
  printerName?: string
}

/** 任务事件类型：阶段变化及工作区操作。 */
export type JobEventType =
  'cancelPending' | 'paused' | 'resumed' | PrintJob['status']

/** 不含原始打印内容的工作区任务快照。 */
export interface DesktopJob extends PrintJob {
  cancelPending?: boolean
  canReprint?: boolean
  copies?: number
  format?: 'html' | 'pdf' | 'template'
  name?: string
  options?: PrintRequest['options']
  pages?: number
  paused?: boolean
  previousJobId?: string
  /** 首次开始渲染的时间，用于计算客户端执行耗时。 */
  startedAt?: number
}

/** 单次执行尝试的阶段；任务被重新排队时记为 `interrupted`。 */
export type JobAttemptStatus =
  | 'canceled'
  | 'failed'
  | 'interrupted'
  | 'previewing'
  | 'rendering'
  | 'submitted'
  | 'submitting'
  | 'unknown'

/** 任务执行尝试记录。 */
export interface DesktopJobAttempt {
  attemptNumber: number
  copies: number
  /** 尝试结束时距开始的毫秒数；进行中为空。 */
  durationMs?: number
  error?: string
  finishedAt?: number
  /** 渲染产物仍保存在客户端。 */
  hasArtifact: boolean
  id: string
  jobId: string
  pages?: number
  previewingAt?: number
  printerName: string
  startedAt: number
  status: JobAttemptStatus
  submittingAt?: number
  warnings: string[]
}

/** 任务审计事件；`actor` 为任务来源或 `system`。 */
export interface DesktopJobEvent {
  actor: string
  attemptId?: string
  detail?: Record<string, unknown>
  eventType: JobEventType
  id: number
  jobId: string
  timestamp: number
}

/** 任务详情。 */
export interface DesktopJobDetail {
  attempts: DesktopJobAttempt[]
  events: DesktopJobEvent[]
  job: DesktopJob
}

/** 任务统计的分组维度；日期分组使用本地时区。 */
export type JobStatisticsGroup =
  'day' | 'month' | 'printer' | 'source' | 'status' | 'week'

/** 一组任务的计数。 */
export interface JobStatisticsCounts {
  canceled: number
  failed: number
  submitted: number
  total: number
  unknown: number
}

/** 任务统计；平均耗时只计算已结束的执行尝试。 */
export interface DesktopJobStatistics extends JobStatisticsCounts {
  averageDurationMs?: number
  groups?: (JobStatisticsCounts & { key: string })[]
}

/** 任务统计查询；按创建时间筛选，包含两端。 */
export interface DesktopJobStatisticsQuery {
  endTime?: number
  groupBy?: JobStatisticsGroup
  printerName?: string
  startTime?: number
}

/** 宿主界面可以使用的桌面能力。 */
export interface DesktopApi {
  actOnJob(action: JobStateAction, id: string): Promise<boolean>
  /** 清理当前目录的诊断日志和运行日志列表。 */
  clearLogs(): Promise<void>
  completePairingApproval(id: string, approved: boolean): Promise<boolean>
  completePrinterSelection(id: string, name: null | string): Promise<boolean>
  /** 保存监听配置；失败时返回 null，详细原因写入诊断日志。 */
  configure(config: ConnectionConfig): Promise<null | ServerInfo>
  /** 生成一次性配对码并替换旧码；用于「连接与配对」展示。 */
  createPairing(): Promise<PairingCodeInfo>
  discardPrintPreview(id: string): Promise<void>
  getGeneralPreferences(): Promise<GeneralPreferences>
  getJobDetail(id: string): Promise<DesktopJobDetail | null>
  getJobStatistics(
    query?: DesktopJobStatisticsQuery,
  ): Promise<DesktopJobStatistics>
  getPairingApproval(): Promise<null | PairingApproval>
  getPrinterSelection(): Promise<null | PrinterSelection>
  getPrintPreferences(): Promise<PrintPreferences>
  getTheme(): Promise<DesktopThemeMode>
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
  onThemeChanged(listener: (mode: DesktopThemeMode) => void): () => void
  openLogDirectory(): Promise<void>
  preparePrint(request: PrintRequest): Promise<PreparedPrintPreview>
  reconnect(): Promise<ServerInfo>
  removeJob(id: string): Promise<boolean>
  /** 以已保存的打印内容创建新任务；内容过期或状态不允许时返回 null。 */
  reprintJob(
    action: JobResubmitAction,
    id: string,
    overrides?: JobOverrides,
  ): Promise<null | PrintJob>
  revokeTrust(id: string): Promise<void>
  selectLogDirectory(): Promise<null | string>
  /** 选择单个 TLS 文件；取消时返回 null。 */
  selectTlsFile(): Promise<null | string>
  serverInfo(): Promise<ServerInfo>
  setGeneralPreferences(
    value: GeneralPreferenceChange,
  ): Promise<GeneralPreferences>
  setPrintPreferences(value: PrintPreferences): Promise<PrintPreferences>
  setTheme(mode: DesktopThemeMode): Promise<void>
  submit(request: PrintRequest): Promise<PrintJob>
  submitPrintPreview(id: string): Promise<PrintJob>
  /** 不传端点时测试当前监听；传入新端点时测试其绑定能力。 */
  testListener(address?: ListenerAddress): Promise<boolean>
}

/** 窗口间共享的受限宿主接口。 */
declare global {
  interface Window {
    desktop: DesktopApi
    interaction: InteractionApi
    interactionPage?: InteractionPageApi
  }
}
