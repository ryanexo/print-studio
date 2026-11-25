import type {
  ConnectionConfig,
  DesktopDialogOpenRequest,
  DesktopDialogRequest,
  DesktopDialogResult,
  DesktopJob,
  DesktopShellState,
  JobAction,
  JobOverrides,
  PairingApproval,
  PrinterInfo,
  PrinterSelection,
  PrintJob,
  PrintRequest,
  ServerInfo,
  WindowAction,
} from './contracts'
import type {
  WindowMessage,
  WindowOpenRequest,
  WindowState,
} from './interaction'
import type { DesktopThemeMode, PrintPreferences } from './preferences'

/** 对话框操作失败时由主进程返回的结果。 */
export type DesktopDialogIpcResult = DesktopDialogResult | { error: true }

/** 单个请求通道的参数和结果。 */
type Request<Input, Output> = { input: Input; output: Output }

/** 渲染进程向主进程发起的请求契约。 */
export interface DesktopIpcRequests {
  'dialog:dismiss': Request<string, void>
  'dialog:open': Request<DesktopDialogOpenRequest, DesktopDialogIpcResult>
  'dialog:request': Request<undefined, DesktopDialogRequest>
  'jobs:action': Request<
    { action: JobAction; id: string; overrides?: JobOverrides },
    boolean
  >
  'jobs:list': Request<undefined, DesktopJob[]>
  'jobs:remove': Request<string, boolean>
  'jobs:submit': Request<PrintRequest, PrintJob>
  'logs:list': Request<undefined, string[]>
  'notification:show': Request<{ body: string; title: string }, void>
  'pairing:approval': Request<undefined, null | PairingApproval>
  'pairing:approval:complete': Request<
    { approved: boolean; id: string },
    boolean
  >
  'pairing:create': Request<undefined, { code: string; expiresAt: number }>
  'pairing:revoke': Request<string, void>
  'preference:get-print': Request<undefined, PrintPreferences>
  'preference:get-theme': Request<undefined, DesktopThemeMode>
  'preference:initialize-theme': Request<
    DesktopThemeMode | undefined,
    DesktopThemeMode
  >
  'preference:set-print': Request<PrintPreferences, PrintPreferences>
  'preference:set-theme': Request<DesktopThemeMode, void>
  'printers:list': Request<boolean | undefined, PrinterInfo[]>
  'printers:selection': Request<undefined, null | PrinterSelection>
  'printers:selection:complete': Request<
    { id: string; name: null | string },
    boolean
  >
  'server:configure': Request<ConnectionConfig, null | ServerInfo>
  'server:info': Request<undefined, ServerInfo>
  'server:reconnect': Request<undefined, ServerInfo>
  'server:select-tls-file': Request<undefined, null | string>
  'window:action': Request<WindowAction, void>
  'window:close': Request<string, void>
  'window:close-all': Request<undefined, void>
  'window:destroy': Request<string, void>
  'window:focus': Request<string, void>
  'window:get': Request<string, undefined | WindowState>
  'window:get-all': Request<undefined, WindowState[]>
  'window:hide': Request<string, void>
  'window:open': Request<WindowOpenRequest, WindowState>
  'window:page-action': Request<'close' | 'maximize' | 'minimize', void>
  'window:page-data': Request<undefined, Record<string, unknown> | undefined>
  'window:page-send': Request<{ data: unknown; id: string }, void>
  'window:send': Request<{ data: unknown; id: string }, void>
  'window:show': Request<string, void>
  'window:state': Request<undefined, DesktopShellState>
}

/** 渲染进程向主进程发送的单向消息契约。 */
export interface DesktopIpcMessages {
  'dialog:complete': DesktopDialogResult
  'dialog:theme': 'dark' | 'light'
}

/** 主进程向渲染进程发布的事件契约。 */
export interface DesktopIpcEvents {
  'jobs:changed': undefined
  'pairing:approval': null | PairingApproval
  'preference:theme-changed': DesktopThemeMode
  'printers:selection': null | PrinterSelection
  'server:changed': undefined
  'window:close-requested': undefined
  'window:data': Record<string, unknown> | undefined
  'window:message': WindowMessage
  'window:page-state': boolean
  'window:state': boolean
}

/** 客户端受控 IPC 通道。 */
export type DesktopIpcChannel =
  keyof DesktopIpcEvents | keyof DesktopIpcMessages | keyof DesktopIpcRequests
