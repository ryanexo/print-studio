import type {
  ConnectionConfig,
  ConnectionSnapshot,
  DeleteGeneratedTlsResult,
  DesktopJob,
  DesktopJobDetail,
  DesktopJobStatistics,
  DesktopJobStatisticsQuery,
  DesktopShellState,
  GeneratedTlsLocation,
  JobEditInput,
  JobOverrides,
  JobReorderTarget,
  JobResubmitAction,
  JobStateAction,
  ListenerAddress,
  PairingApproval,
  PairingCodeInfo,
  PrinterInfo,
  PrinterSelection,
  PrintJob,
  PrintRequest,
  PrintWindowData,
  PrintWindowSettings,
  PrintWindowUpdate,
  ServerInfo,
  TemplatePrintInput,
  WindowAction,
} from './contracts'
import type { DailyLogSnapshot } from './diagnostics'
import type {
  PageWindowAction,
  WindowMessage,
  WindowOpenRequest,
  WindowState,
} from './interaction'
import type {
  DesktopThemeMode,
  GeneralPreferenceChange,
  GeneralPreferences,
  JobHistoryRange,
  PrinterSettings,
  PrinterSettingsChange,
  PrintPreferences,
  ResetDataRequest,
} from './preferences'
import type { DesktopUpdateInstallResult, DesktopUpdateState } from './update'

/** 单个请求通道的参数和结果。 */
type Request<Input, Output> = { input: Input; output: Output }

/** 渲染进程向主进程发起的请求契约。 */
export interface DesktopIpcRequests {
  'jobs:action': Request<{ action: JobStateAction; id: string }, boolean>
  'jobs:artifact': Request<{ attemptId: string; id: string }, null | string>
  'jobs:clear-history': Request<JobHistoryRange, number>
  'jobs:detail': Request<string, DesktopJobDetail | null>
  'jobs:edit': Request<{ id: string; update: JobEditInput }, boolean>
  'jobs:list': Request<undefined, DesktopJob[]>
  'jobs:remove': Request<string, boolean>
  'jobs:reorder': Request<{ id: string; target: JobReorderTarget }, boolean>
  'jobs:reprint': Request<
    { action: JobResubmitAction; id: string; overrides?: JobOverrides },
    null | PrintJob
  >
  'jobs:statistics': Request<
    DesktopJobStatisticsQuery | undefined,
    DesktopJobStatistics
  >
  'jobs:submit': Request<PrintRequest, PrintJob>
  'logs:clear': Request<undefined, void>
  'logs:list': Request<string | undefined, DailyLogSnapshot>
  'logs:open-directory': Request<undefined, void>
  'logs:select-directory': Request<undefined, null | string>
  'notification:show': Request<{ body: string; title: string }, void>
  'pairing:approval': Request<undefined, null | PairingApproval>
  'pairing:approval:complete': Request<
    { approved: boolean; id: string },
    boolean
  >
  'pairing:create': Request<undefined, PairingCodeInfo>
  'pairing:revoke': Request<string, void>
  'preference:get-general': Request<undefined, GeneralPreferences>
  'preference:get-print': Request<undefined, PrintPreferences>
  'preference:get-theme': Request<undefined, DesktopThemeMode>
  'preference:initialize-theme': Request<
    DesktopThemeMode | undefined,
    DesktopThemeMode
  >
  'preference:set-general': Request<GeneralPreferenceChange, GeneralPreferences>
  'preference:set-print': Request<PrintPreferences, PrintPreferences>
  'preference:set-theme': Request<DesktopThemeMode, void>
  'preview:confirm': Request<undefined, void>
  'preview:data': Request<undefined, PrintWindowData>
  'preview:fail': Request<undefined, void>
  'preview:printer-preferences': Request<string, void>
  'preview:printers': Request<boolean, PrinterInfo[]>
  'preview:update': Request<PrintWindowSettings, PrintWindowUpdate>
  'print:open': Request<TemplatePrintInput, null | PrintJob>
  'print:open-page': Request<TemplatePrintInput, null | PrintJob>
  'printers:list': Request<boolean | undefined, PrinterInfo[]>
  'printers:selection': Request<undefined, null | PrinterSelection>
  'printers:selection:complete': Request<
    { id: string; name: null | string },
    boolean
  >
  'printers:set-settings': Request<PrinterSettingsChange, PrinterSettings>
  'printers:settings': Request<undefined, PrinterSettings>
  'server:configure': Request<ConnectionConfig, null | ServerInfo>
  'server:delete-generated-tls-certificates': Request<
    undefined,
    DeleteGeneratedTlsResult | null
  >
  'server:generate-tls-certificate': Request<undefined, null | ServerInfo>
  'server:info': Request<undefined, ConnectionSnapshot>
  'server:open-generated-tls-location': Request<GeneratedTlsLocation, boolean>
  'server:reconnect': Request<undefined, ServerInfo>
  'server:select-tls-file': Request<undefined, null | string>
  'server:test-listener': Request<ListenerAddress | undefined, boolean>
  'system:reset-data': Request<ResetDataRequest, 'busy' | 'started'>
  'update:decide': Request<{ approved: boolean; id: string }, void>
  'update:dismiss': Request<string, void>
  'update:install': Request<string, DesktopUpdateInstallResult>
  'update:state': Request<undefined, DesktopUpdateState>
  'window:action': Request<WindowAction, void>
  'window:close': Request<string, void>
  'window:close-all': Request<undefined, void>
  'window:destroy': Request<string, void>
  'window:focus': Request<string, void>
  'window:get': Request<string, undefined | WindowState>
  'window:get-all': Request<undefined, WindowState[]>
  'window:hide': Request<string, void>
  'window:open': Request<WindowOpenRequest, WindowState>
  'window:page-action': Request<PageWindowAction, void>
  'window:page-data': Request<undefined, Record<string, unknown> | undefined>
  'window:page-send': Request<{ data: unknown; id: string }, void>
  'window:send': Request<{ data: unknown; id: string }, void>
  'window:show': Request<string, void>
  'window:state': Request<undefined, DesktopShellState>
}

/** 主进程向渲染进程发布的事件契约。 */
export interface DesktopIpcEvents {
  'jobs:changed': undefined
  'pairing:approval': null | PairingApproval
  'preference:theme-changed': DesktopThemeMode
  'printers:selection': null | PrinterSelection
  'server:changed': undefined
  'update:changed': undefined
  'window:close-requested': boolean
  'window:data': Record<string, unknown> | undefined
  'window:hidden': undefined
  'window:message': WindowMessage
  'window:page-state': boolean
  'window:state': boolean
}

/** 客户端受控 IPC 通道。 */
export type DesktopIpcChannel =
  keyof DesktopIpcEvents | keyof DesktopIpcRequests
