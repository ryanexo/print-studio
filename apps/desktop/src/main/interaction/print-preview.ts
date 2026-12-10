import { parsePrintRequest } from '@printstack/bridge'
import { randomUUID } from 'node:crypto'

import type {
  PrinterInfo,
  PrintJob,
  PrintPreviewData,
  PrintRequest,
  PrintWindowData,
  PrintWindowSettings,
  PrintWindowUpdate,
  TemplatePrintInput,
} from '../../shared/contracts'
import type { PreparedPrint } from '../core/queue'
import type { createIpcManager } from './ipc-manager'
import type { createWindowManager } from './window-manager'

import { previewPrinter } from '../core/printers'
import {
  PrintCanceledError,
  PrintPageLimitError,
  PrintPageSelectionError,
} from '../core/queue'

/** 用户确认的打印请求及对应版面。 */
export interface ReviewedPrint<Prepared extends PreparedPrint = PreparedPrint> {
  prepared: Prepared
  request: PrintRequest
}

/** 打印窗口使用的宿主能力。 */
interface PrintWindowExecutor<Prepared extends PreparedPrint> {
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
  openPrinterPreferences(printerName: string): Promise<void>
  prepare(request: PrintRequest): Promise<Prepared>
}

/** 单个打印窗口的草稿和结束回调。 */
interface PreviewSession<Prepared extends PreparedPrint> {
  complete(): Promise<void>
  fail(): void
  prepared?: Prepared
  request: PrintRequest
  revision: number
}

/** 将主进程持有的版面映射为窗口所需的数据。 */
function previewData(
  prepared: PreparedPrint,
  request: PrintRequest,
): PrintPreviewData {
  const common = {
    copies: request.copies,
    printerName: request.printerName,
    settings: request.options,
  }
  if (prepared.format === 'html') {
    if (!prepared.sheet || !prepared.pages) {
      throw new Error('Invalid HTML print layout')
    }
    return {
      ...common,
      html: prepared.content,
      pages: prepared.pages,
      sheet: prepared.sheet,
    }
  }
  return { ...common, pdf: prepared.content }
}

/** 在取消时结束等待，避免关闭父窗口后继续打开打印窗口。 */
async function waitUntil(
  operation: Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!signal) {
    return operation
  }
  if (signal.aborted) {
    throw new PrintCanceledError('Print preview canceled')
  }
  let abort: (() => void) | undefined
  try {
    await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        abort = () => reject(new PrintCanceledError('Print preview canceled'))
        signal.addEventListener('abort', abort, { once: true })
      }),
    ])
  } finally {
    if (abort) {
      signal.removeEventListener('abort', abort)
    }
  }
}

/** 管理本地和队列任务共用的模态打印窗口。 */
export function createPrintPreview<
  Prepared extends PreparedPrint = PreparedPrint,
>(
  windows: Pick<
    ReturnType<typeof createWindowManager>,
    | 'create'
    | 'destroy'
    | 'getBuiltinPageUrl'
    | 'getNative'
    | 'getPrintPreviewSender'
    | 'present'
  >,
) {
  const sessions = new Map<string, PreviewSession<Prepared>>()
  const parents = new Map<string, Promise<void>>()
  let executor: PrintWindowExecutor<Prepared> | undefined
  let workspaceReady = false
  let releaseWorkspace: (() => void) | undefined
  const workspace = new Promise<void>((resolve) => {
    releaseWorkspace = resolve
  })

  /** 返回已经装配的打印能力。 */
  function requireExecutor(): PrintWindowExecutor<Prepared> {
    if (!executor) {
      throw new Error('Print executor is unavailable')
    }
    return executor
  }

  /** 将 IPC 发送者映射到仍然有效的窗口会话。 */
  function identify(event: Electron.IpcMainInvokeEvent): string | undefined {
    const id = windows.getPrintPreviewSender(event.sender, event.senderFrame)
    return id && sessions.has(id) ? id : undefined
  }

  /** 返回仍在等待确认的窗口会话。 */
  function requireSession(id: string): PreviewSession<Prepared> {
    const session = sessions.get(id)
    if (!session) {
      throw new Error('Print preview is no longer available')
    }
    return session
  }

  /** 更新设备和版面；迟到的结果不会覆盖较新的草稿。 */
  async function update(
    id: string,
    value: unknown,
  ): Promise<PrintWindowUpdate> {
    const session = requireSession(id)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Invalid print settings')
    }
    const settings = value as Partial<PrintWindowSettings>
    const request = parsePrintRequest({
      ...session.request,
      copies: settings.copies,
      options: settings.options,
      printerName: settings.printerName || 'unresolved',
    })
    if (request.options?.mode === 'silent') {
      throw new Error('Print window requires preview mode')
    }
    const revision = ++session.revision
    session.prepared = undefined
    try {
      const prepared = await requireExecutor().prepare(request)
      if (sessions.get(id) !== session || revision !== session.revision) {
        return { error: 'render' }
      }
      session.request = request
      session.prepared = prepared
      return {
        preview: previewData(prepared, request),
        warnings: prepared.warnings,
      }
    } catch (error) {
      if (error instanceof PrintPageLimitError) {
        return {
          error: 'page-limit',
          maxPages: error.maxPages,
          pages: error.pages,
        }
      }
      if (error instanceof PrintPageSelectionError) {
        return { error: 'pages' }
      }
      console.error('Print window rendering failed', error)
      return { error: 'render' }
    }
  }

  /** 注册仅供对应打印窗口主 frame 使用的宿主操作。 */
  function register(
    ipc: Pick<ReturnType<typeof createIpcManager>, 'handlePage'>,
  ): void {
    ipc.handlePage('preview:data', identify, (id): PrintWindowData => {
      const session = requireSession(id)
      const data: PrintWindowData = {
        copies: session.request.copies,
        printerName:
          session.request.printerName === 'unresolved'
            ? ''
            : session.request.printerName,
        settings: session.request.options,
        warnings: session.prepared?.warnings ?? [],
      }
      if (session.prepared) {
        data.preview = previewData(session.prepared, session.request)
      }
      return data
    })
    ipc.handlePage('preview:confirm', identify, (id) =>
      requireSession(id).complete(),
    )
    ipc.handlePage('preview:fail', identify, (id) => requireSession(id).fail())
    ipc.handlePage('preview:printers', identify, (id, refresh) => {
      requireSession(id)
      return requireExecutor().listPrinters(refresh === true)
    })
    ipc.handlePage(
      'preview:printer-preferences',
      identify,
      async (id, value) => {
        requireSession(id)
        if (typeof value !== 'string' || !value.trim()) {
          throw new Error('Invalid printer name')
        }
        const printers = await requireExecutor().listPrinters(true)
        if (!printers.some((printer) => printer.name === value)) {
          throw new Error('Selected printer is unavailable')
        }
        await requireExecutor().openPrinterPreferences(value)
      },
    )
    ipc.handlePage('preview:update', identify, update)
  }

  /** 在同一个父窗口下依次运行模态打印会话。 */
  async function withParent<T>(
    parentId: string,
    signal: AbortSignal | undefined,
    action: () => Promise<T>,
  ): Promise<T> {
    const previous = parents.get(parentId) ?? Promise.resolve()
    let release: (() => void) | undefined
    const current = new Promise<void>((resolve) => {
      release = resolve
    })
    const tail = previous.then(() => current)
    parents.set(parentId, tail)
    void tail.then(() => {
      if (parents.get(parentId) === tail) {
        parents.delete(parentId)
      }
    })
    try {
      await waitUntil(previous, signal)
      if (parentId === 'main' && !workspaceReady) {
        await waitUntil(workspace, signal)
      }
      if (!windows.getNative(parentId)) {
        throw new Error('Print parent window is unavailable')
      }
      windows.present(parentId)
      return await action()
    } finally {
      release?.()
    }
  }

  /** 打开一个绑定到父窗口的打印会话。 */
  async function show<T>(options: {
    attention?: boolean
    confirm(reviewed: ReviewedPrint<Prepared>): Promise<T> | T
    parentId: string
    prepared?: Prepared
    request: PrintRequest
    signal?: AbortSignal
  }): Promise<null | T> {
    return withParent(options.parentId, options.signal, async () => {
      if (options.signal?.aborted) {
        throw new PrintCanceledError('Print preview canceled')
      }
      const id = `print:preview:${randomUUID()}`
      const url = windows.getBuiltinPageUrl('print-preview')
      const window = windows.create({
        height: 780,
        id,
        minHeight: 580,
        minWidth: 760,
        modal: true,
        parentId: options.parentId,
        role: 'print-preview',
        show: false,
        width: 1080,
      })
      let removeAbortListener: (() => void) | undefined
      try {
        const decision = new Promise<null | T>((resolve, reject) => {
          let confirming = false
          const cancel = () => resolve(null)
          window.once('closed', cancel)
          window.webContents.once('render-process-gone', () =>
            reject(new Error('Print window renderer stopped')),
          )
          options.signal?.addEventListener('abort', cancel, { once: true })
          removeAbortListener = () =>
            options.signal?.removeEventListener('abort', cancel)
          const session: PreviewSession<Prepared> = {
            async complete() {
              if (confirming || !session.prepared) {
                throw new Error('Print preview is not ready')
              }
              confirming = true
              const revision = session.revision
              const prepared = session.prepared
              const request = session.request
              try {
                const printers = await requireExecutor().listPrinters(true)
                if (
                  !printers.some(
                    (printer) => printer.name === request.printerName,
                  )
                ) {
                  throw new Error('Selected printer is unavailable')
                }
                if (
                  options.signal?.aborted ||
                  sessions.get(id) !== session ||
                  session.revision !== revision
                ) {
                  throw new PrintCanceledError('Print preview canceled')
                }
                const result = await options.confirm({ prepared, request })
                resolve(result)
              } finally {
                confirming = false
              }
            },
            fail: () => reject(new Error('Could not render the print preview')),
            prepared: options.prepared,
            request: options.request,
            revision: 0,
          }
          sessions.set(id, session)
        })
        const loading = Promise.resolve().then(async () => {
          await window.loadURL(url)
          if (!options.signal?.aborted && windows.getNative(id)) {
            windows.present(id, options.attention)
          }
        })
        return await Promise.race([decision, loading.then(() => decision)])
      } finally {
        sessions.delete(id)
        removeAbortListener?.()
        if (windows.getNative(id)) {
          windows.destroy(id)
        }
      }
    })
  }

  /** 在已入队任务提交设备前，返回用户确认的请求和版面。 */
  async function review(
    prepared: Prepared,
    request: PrintRequest,
    signal: AbortSignal,
  ): Promise<ReviewedPrint<Prepared>> {
    const result = await show({
      attention: true,
      confirm: (reviewed) => reviewed,
      parentId: 'main',
      prepared,
      request,
      signal,
    })
    if (!result) {
      throw new PrintCanceledError('Print preview canceled')
    }
    return result
  }

  /** 打开模板打印窗口；用户确认后才创建本地任务。 */
  async function open(
    value: TemplatePrintInput,
    parentId: string,
    submit: (request: PrintRequest, prepared: Prepared) => PrintJob,
    resolveDefault: (printers: readonly PrinterInfo[]) => null | string,
  ): Promise<null | PrintJob> {
    const printers = await requireExecutor().listPrinters()
    const printerName =
      previewPrinter(printers, resolveDefault(printers))?.name ?? 'unresolved'
    const request = parsePrintRequest({
      copies: 1,
      document: value.document,
      idempotencyKey: randomUUID(),
      input: value.input,
      options: { mode: 'preview' },
      printerName,
    })
    return show({
      confirm: ({ prepared, request: selected }) => submit(selected, prepared),
      parentId,
      request,
    })
  }

  return {
    configure(value: PrintWindowExecutor<Prepared>) {
      executor = value
    },
    open,
    register,
    review,
    workspaceReady() {
      workspaceReady = true
      releaseWorkspace?.()
    },
  }
}
