import type {
  DesktopDialogRequest,
  DesktopDialogResult,
  DesktopShellState,
  PrintJob,
  TemplatePrintInput,
  WindowAction,
} from './contracts'

export type WindowType =
  'drawer' | 'hidden' | 'main' | 'page' | 'popup' | 'tool'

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
  onCloseRequested(listener: (canHide: boolean) => void): () => void
  onHidden(listener: () => void): () => void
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

/** 受管页面可以对自身执行的标题栏操作。 */
export type PageWindowAction = 'close' | 'maximize' | 'minimize'

export interface InteractionPageApi {
  action(action: PageWindowAction): Promise<void>
  chrome: Readonly<{ maximizable: boolean; title: string }>
  getData(): Promise<Record<string, unknown> | undefined>
  onData(
    listener: (data: Record<string, unknown> | undefined) => void,
  ): () => void
  onMessage(listener: (message: WindowMessage) => void): () => void
  onState(listener: (maximized: boolean) => void): () => void
  print(
    document: TemplatePrintInput['document'],
    input: TemplatePrintInput['input'],
  ): Promise<null | PrintJob>
  send(id: string, data: unknown): Promise<void>
}

export interface InteractionDialogApi {
  alert(
    options: Omit<
      Extract<DesktopDialogRequest, { kind: 'notice' }>,
      'id' | 'kind'
    >,
  ): Promise<void>
  confirm(
    options: Omit<
      Extract<DesktopDialogRequest, { kind: 'notice' }>,
      'id' | 'kind'
    >,
  ): Promise<boolean>
  dismiss(id: string): void
  open(request: DesktopDialogRequest): Promise<DesktopDialogResult>
  prompt(
    options: Omit<
      Extract<DesktopDialogRequest, { kind: 'prompt' }>,
      'id' | 'kind'
    >,
  ): Promise<null | string>
}

export interface InteractionNotificationApi {
  show(options: { body: string; title: string }): Promise<void>
}

export interface InteractionApi {
  notification: InteractionNotificationApi
  window: InteractionWindowApi
}
