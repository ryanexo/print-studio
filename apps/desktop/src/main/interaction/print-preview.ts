import { randomUUID } from 'node:crypto'

import type { PrintPreviewData, PrintRequest } from '@/shared/contracts'

import type { PreparedPrint } from '../core/queue'
import type { createIpcManager } from './ipc-manager'
import type { createWindowManager } from './window-manager'

import { PrintCanceledError } from '../core/queue'

/** 单个预览窗口及其等待确认结果。 */
interface PreviewSession {
  confirm(): void
  data: PrintPreviewData
  fail(): void
}

/** 打开绑定到打印产物的预览，仅接受对应窗口主 frame 的确认。 */
export function createPrintPreview(
  windows: Pick<
    ReturnType<typeof createWindowManager>,
    | 'create'
    | 'destroy'
    | 'focus'
    | 'getBuiltinPageUrl'
    | 'getNative'
    | 'getPrintPreviewSender'
    | 'show'
  >,
) {
  const sessions = new Map<string, PreviewSession>()

  /** 将 IPC 发送者映射到仍在等待确认的窗口。 */
  function identify(event: Electron.IpcMainInvokeEvent): string | undefined {
    const id = windows.getPrintPreviewSender(event.sender, event.senderFrame)
    return id && sessions.has(id) ? id : undefined
  }

  /** 预览关闭后，迟到的请求不得读取内容或确认打印。 */
  function requireSession(id: string): PreviewSession {
    const preview = sessions.get(id)
    if (!preview) {
      throw new Error('Print preview is no longer available')
    }
    return preview
  }

  /** 将预览读写接入客户端统一的 IPC 清理生命周期。 */
  function register(
    ipc: Pick<ReturnType<typeof createIpcManager>, 'handlePage'>,
  ): void {
    ipc.handlePage('preview:data', identify, (id) => requireSession(id).data)
    ipc.handlePage('preview:confirm', identify, (id) =>
      requireSession(id).confirm(),
    )
    ipc.handlePage('preview:fail', identify, (id) => requireSession(id).fail())
  }

  /** 在预览明确确认前不允许向系统队列提交。 */
  async function review(
    prepared: PreparedPrint,
    request: PrintRequest,
    signal: AbortSignal,
  ): Promise<void> {
    if (signal.aborted) {
      throw new PrintCanceledError('Print preview canceled')
    }
    const id = `print:preview:${randomUUID()}`
    const url = windows.getBuiltinPageUrl('print-preview')
    const window = windows.create({ id, role: 'print-preview', show: false })
    let removeAbortListener: (() => void) | undefined
    try {
      const decision = new Promise<void>((resolve, reject) => {
        /** 关闭窗口或取消队列任务时，预览不得继续等待。 */
        function cancel(): void {
          reject(new PrintCanceledError('Print preview canceled'))
        }

        window.webContents.once('render-process-gone', () => {
          reject(new Error('Print preview renderer stopped'))
        })
        window.once('closed', cancel)
        signal.addEventListener('abort', cancel, { once: true })
        removeAbortListener = () => signal.removeEventListener('abort', cancel)

        sessions.set(id, {
          confirm: resolve,
          data: {
            copies: request.copies,
            pdf: prepared.content,
            printerName: request.printerName,
            settings: request.options,
          },
          fail: () => reject(new Error('Could not render the print preview')),
        })
      })
      const loading = Promise.resolve().then(async () => {
        await window.loadURL(url)
        if (!signal.aborted && windows.getNative(id)) {
          windows.show(id)
          windows.focus(id)
        }
      })
      await Promise.all([loading, decision])
    } finally {
      sessions.delete(id)
      removeAbortListener?.()
      if (windows.getNative(id)) {
        windows.destroy(id)
      }
    }
  }

  return { register, review }
}
