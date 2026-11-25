import type {
  DesktopDialogOpenRequest,
  DesktopDialogResult,
  DesktopShellState,
  WindowAction,
} from './contracts'

export type WindowType =
  'dialog' | 'drawer' | 'hidden' | 'main' | 'page' | 'popup' | 'tool'

/** 可由工作区打开的受管页面标识。 */
export type ManagedPageId = 'render'

export interface WindowOpenRequest {
  data?: Record<string, unknown>
  height?: number
  id: string
  maximizable?: boolean
  minHeight?: number
  minWidth?: number
  modal?: boolean
  page: ManagedPageId
  parentId?: string
  resizable?: boolean
  reuse?: boolean
  show?: boolean
  singleton?: boolean
  title?: string
  type: Extract<WindowType, 'drawer' | 'page' | 'popup' | 'tool'>
  width?: number
}

export interface WindowState {
  focused: boolean
  height: number
  id: string
  maximized: boolean
  minimized: boolean
  type: WindowType
  visible: boolean
  width: number
}

export interface InteractionWindowApi {
  action(action: WindowAction): Promise<void>
  close(id: string): Promise<void>
  closeAll(): Promise<void>
  destroy(id: string): Promise<void>
  focus(id: string): Promise<void>
  get(id: string): Promise<undefined | WindowState>
  getAll(): Promise<WindowState[]>
  getShellState(): Promise<DesktopShellState>
  hide(id: string): Promise<void>
  onCloseRequested(listener: () => void): () => void
  onMessage(listener: (message: WindowMessage) => void): () => void
  onState(listener: (maximized: boolean) => void): () => void
  open(options: WindowOpenRequest): Promise<WindowState>
  send(id: string, data: unknown): Promise<void>
  show(id: string): Promise<void>
}

export interface WindowMessage {
  data: unknown
  sourceId: string
}

export interface InteractionPageApi {
  getData(): Promise<Record<string, unknown> | undefined>
  onData(
    listener: (data: Record<string, unknown> | undefined) => void,
  ): () => void
  onMessage(listener: (message: WindowMessage) => void): () => void
  send(id: string, data: unknown): Promise<void>
}

export interface InteractionDialogApi {
  alert(
    options: Omit<
      Extract<DesktopDialogOpenRequest, { kind: 'notice' }>,
      'id' | 'kind'
    >,
  ): Promise<void>
  confirm(
    options: Omit<
      Extract<DesktopDialogOpenRequest, { kind: 'notice' }>,
      'id' | 'kind'
    >,
  ): Promise<boolean>
  dismiss(id: string): Promise<void>
  open(request: DesktopDialogOpenRequest): Promise<DesktopDialogResult>
  prompt(
    options: Omit<
      Extract<DesktopDialogOpenRequest, { kind: 'prompt' }>,
      'id' | 'kind'
    >,
  ): Promise<null | string>
}

export interface InteractionNotificationApi {
  show(options: { body: string; title: string }): Promise<void>
}

export interface InteractionApi {
  dialog: InteractionDialogApi
  notification: InteractionNotificationApi
  window: InteractionWindowApi
}
