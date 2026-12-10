import type {
  DesktopInfo,
  PrinterInfo,
  PrintJob,
  PrintRequest,
  PrintSettings,
} from '@printstack/bridge'

import type { DailyLogSnapshot } from './diagnostics'
import type { InteractionApi, InteractionPageApi } from './interaction'
import type {
  DesktopThemeMode,
  GeneralPreferenceChange,
  GeneralPreferences,
  JobHistoryRange,
  PrinterSettings,
  PrinterSettingsChange,
  PrintPreferences,
  ResetDataRequest,
  WindowCloseChoice,
} from './preferences'
import type { DesktopUpdateInstallResult, DesktopUpdateState } from './update'

export type { PrintPreferences } from './preferences'
export type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
  PrintSettings,
} from '@printstack/bridge'

/** 预览窗口读取的独立打印产物及参数，不包含原始输入。 */
export interface PrintPreviewData {
  copies: number
  html?: string
  pages?: number
  pdf?: string
  printerName: string
  settings?: PrintSettings
  sheet?: { height: number; width: number }
}

/** 任务保存的 HTML 版面和纸张信息。 */
export interface HtmlPrintArtifact {
  format: 'html'
  grayscale?: boolean
  html: string
  pages: number
  sheet: { height: number; width: number }
}

/** 打印子窗口可调整的设备和打印参数。 */
export interface PrintWindowSettings {
  copies: number
  options: PrintSettings
  printerName: string
}

/** 打印子窗口的初始参数与已准备的版面。 */
export interface PrintWindowData {
  copies: number
  preview?: PrintPreviewData
  printerName: string
  settings?: PrintSettings
  warnings: string[]
}

/** 打印子窗口更新版面的结果。 */
export type PrintWindowUpdate =
  | { error: 'page-limit'; maxPages: number; pages: number }
  | { error: 'pages' | 'render' }
  | { preview: PrintPreviewData; warnings: string[] }

/** 可由桌面界面调用的模板打印输入。 */
export interface TemplatePrintInput {
  document: NonNullable<PrintRequest['document']>
  input: Record<string, unknown>
}

/** 桌面界面正在处理的网页打印机选择。 */
export interface PrinterSelection {
  account: string
  id: string
  origin: string
  printers: PrinterInfo[]
  /** 缺少静默打印目标时为 null，配置的目标不可用时为系统队列名称。 */
  unavailableTarget?: null | string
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
export type PairingMode = DesktopInfo['pairingMode']

/** 桌面客户端监听、TLS 与配对配置。 */
export interface ConnectionConfig extends ListenerAddress {
  certificatePath: string
  keyPath: string
  /** `code` 时网页必须携带桌面生成的配对码，`approval` 时直接弹窗确认。 */
  pairingMode: PairingMode
  /** 本客户端生成的公开根证书路径；使用外部证书时省略。 */
  rootCertificatePath?: string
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

/** 监听端口被占用时仍可读取已保存的连接配置。 */
export interface ServerAddressInUse {
  config: ConnectionConfig
  error: 'address-in-use'
}

/** 客户端生成文件的清理数量、使用状态和可打开的信任材料。 */
export interface GeneratedTlsStatus {
  count: number
  guide?: 'directory' | 'root-and-directory'
  inUse: boolean
}

/** 读取失败时不提供生成文件状态，避免误判为没有生成文件。 */
export type ConnectionSnapshot = (ServerAddressInUse | ServerInfo) & {
  generatedTls?: GeneratedTlsStatus
}

/** 即使文件清理未全部完成，也返回已经生效的配置。 */
export interface DeleteGeneratedTlsResult {
  complete: boolean
  config: ConnectionConfig
}

/** 信任指南允许在系统中打开的目标。 */
export type GeneratedTlsLocation = 'certificate' | 'directory'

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

/** 一次配对审批的最终结果；`cancelled`、`unavailable` 表示未经用户操作的终止。 */
export type PairingApprovalOutcome =
  'approved' | 'cancelled' | 'denied' | 'unavailable' | 'workspace-closed'

/** 快速打印弹层引用的本次模板。 */
export interface QuickPrintTemplateRef {
  document: NonNullable<PrintRequest['document']>
  name: string
  path?: string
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
  | { canHide: boolean; id: string; kind: 'close-workspace' }
  | { canInstall: boolean; id: string; kind: 'update-ready'; version: string }
  | {
      guide?: GeneratedTlsStatus['guide']
      id: string
      kind: 'tls-certificate-guide'
      openLocation(location: GeneratedTlsLocation): Promise<boolean>
      source: 'external' | 'generated' | 'none'
      tlsEnabled: boolean
    }
  | { id: string; kind: 'clear-job-history' }
  | { id: string; kind: 'pairing'; request: PairingApproval }
  | { id: string; kind: 'printer'; request: PrinterSelection }
  | { id: string; kind: 'reset-data' }
  | { id: string; kind: 'update-receiving' }
  | {
      id: string
      kind: 'job-reprint'
      request: { action: JobResubmitAction; job: DesktopJob }
    }
  | {
      id: string
      kind: 'quick-print'
      request: {
        pathForFile(file: File): string
        print(
          document: TemplatePrintInput['document'],
          input: TemplatePrintInput['input'],
        ): Promise<null | PrintJob>
        template?: QuickPrintTemplateRef
      }
    }

/** 模态窗口的确认结果；关闭或取消时为 null。 */
export type DesktopDialogResult =
  | ListenerAddress
  | null
  | ResetDataRequest
  | string
  | true
  | { closeChoice: WindowCloseChoice; remember: boolean }
  | { copies: number; printerName: string }

/** 窗口和文本编辑操作。 */
export type WindowAction =
  | 'close'
  | 'confirm-close'
  | 'copy'
  | 'cut'
  | 'devtools'
  | 'hide-to-tray'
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

/** 编辑等待中任务时可调整的打印参数；模板与数据不可修改。 */
export interface JobEditInput {
  copies?: number
  /** 打开编辑时的任务版本；已更新或开始执行的任务不能被旧草稿覆盖。 */
  expectedSequence?: number
  options?: PrintSettings
  printerName?: string
}

/** 队列顺序调整的目标位置。 */
export type JobReorderTarget = 'down' | 'top' | 'up'

/** 任务事件类型：阶段变化及工作区操作。 */
export type JobEventType =
  'cancelPending' | 'paused' | 'resumed' | 'updated' | PrintJob['status']

/** 不含原始打印内容的工作区任务快照。 */
export interface DesktopJob extends PrintJob {
  cancelPending?: boolean
  canReprint?: boolean
  copies?: number
  format?: 'html' | 'pdf' | 'template'
  /** 最新一次执行尝试的渲染产物仍保存在客户端。 */
  hasArtifact?: boolean
  name?: string
  options?: PrintRequest['options']
  pages?: number
  paused?: boolean
  previousJobId?: string
  /** 队列执行顺序；仅未结束的任务存在，从 1 开始。 */
  queuePosition?: number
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
  clearJobHistory(range: JobHistoryRange): Promise<number>
  /** 清理当前目录的诊断日志和运行日志列表。 */
  clearLogs(): Promise<void>
  completePairingApproval(id: string, approved: boolean): Promise<boolean>
  completePrinterSelection(id: string, name: null | string): Promise<boolean>
  /** 保存监听配置；失败时返回 null，详细原因写入诊断日志。 */
  configure(config: ConnectionConfig): Promise<null | ServerInfo>
  /** 生成一次性配对码并替换旧码；用于「连接与配对」展示。 */
  createPairing(): Promise<PairingCodeInfo>
  /** 删除客户端生成的文件；无法应用新配置时返回 null。 */
  deleteGeneratedTlsCertificates(): Promise<DeleteGeneratedTlsResult | null>
  /** 编辑等待中任务的打印参数；任务不存在或状态不允许时返回 false。 */
  editJob(id: string, update: JobEditInput): Promise<boolean>
  /** 生成并配置证书文件；保留 TLS 开关，失败时返回 null。 */
  generateTlsCertificate(): Promise<null | ServerInfo>
  getGeneralPreferences(): Promise<GeneralPreferences>
  /** 读取任务某次执行尝试的编码产物；不存在时为 null。 */
  getJobArtifact(id: string, attemptId: string): Promise<null | string>
  getJobDetail(id: string): Promise<DesktopJobDetail | null>
  getJobStatistics(
    query?: DesktopJobStatisticsQuery,
  ): Promise<DesktopJobStatistics>
  getPairingApproval(): Promise<null | PairingApproval>
  getPrinterSelection(): Promise<null | PrinterSelection>
  getPrinterSettings(): Promise<PrinterSettings>
  getPrintPreferences(): Promise<PrintPreferences>
  getTheme(): Promise<DesktopThemeMode>
  listJobs(): Promise<DesktopJob[]>
  listLogs(date?: string): Promise<DailyLogSnapshot>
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
  /** 打开当前生成的公开根证书或其所在文件夹。 */
  openGeneratedTlsLocation(location: GeneratedTlsLocation): Promise<boolean>
  openLogDirectory(): Promise<void>
  pathForFile(file: File): string
  print(
    document: TemplatePrintInput['document'],
    input: TemplatePrintInput['input'],
  ): Promise<null | PrintJob>
  reconnect(): Promise<ServerInfo>
  removeJob(id: string): Promise<boolean>
  /** 调整等待中任务在队列中的位置；任务不存在或状态不允许时返回 false。 */
  reorderJob(id: string, target: JobReorderTarget): Promise<boolean>
  /** 以已保存的打印内容创建新任务；内容过期或状态不允许时返回 null。 */
  reprintJob(
    action: JobResubmitAction,
    id: string,
    overrides?: JobOverrides,
  ): Promise<null | PrintJob>
  resetData(request: ResetDataRequest): Promise<'busy' | 'started'>
  revokeTrust(id: string): Promise<void>
  selectLogDirectory(): Promise<null | string>
  /** 选择单个 TLS 文件；取消时返回 null。 */
  selectTlsFile(): Promise<null | string>
  serverInfo(): Promise<ConnectionSnapshot>
  setGeneralPreferences(
    value: GeneralPreferenceChange,
  ): Promise<GeneralPreferences>
  setPrinterSettings(change: PrinterSettingsChange): Promise<PrinterSettings>
  setPrintPreferences(value: PrintPreferences): Promise<PrintPreferences>
  setTheme(mode: DesktopThemeMode): Promise<void>
  submit(request: PrintRequest): Promise<PrintJob>
  /** 不传端点时测试当前监听；传入新端点时测试其绑定能力。 */
  testListener(address?: ListenerAddress): Promise<boolean>
  /** 工作区的离线更新状态及本地确认操作。 */
  updates: {
    decide(id: string, approved: boolean): Promise<void>
    dismiss(id: string): Promise<void>
    install(id: string): Promise<DesktopUpdateInstallResult>
    onChanged(listener: () => void): () => void
    state(): Promise<DesktopUpdateState>
  }
}

/** 窗口间共享的受限宿主接口。 */
declare global {
  interface Window {
    desktop: DesktopApi
    interaction: InteractionApi
    interactionPage?: InteractionPageApi
  }
}
