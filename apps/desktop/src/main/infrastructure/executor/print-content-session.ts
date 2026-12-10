import type { Session } from 'electron'

import { randomUUID } from 'node:crypto'

/** 会话内可加载的打印产物格式。 */
type PrintContentFormat = 'html' | 'pdf'

const mediaTypes: Record<PrintContentFormat, string> = {
  html: 'text/html; charset=utf-8',
  pdf: 'application/pdf',
}

/** 管理绑定到指定窗口的隔离打印产物。 */
interface PrintContentSession {
  /** 撤销所有临时地址并移除会话监听器。 */
  dispose(): void
  /** 只在给定操作期间为该窗口提供产物。 */
  use<T>(
    webContentsId: number,
    format: PrintContentFormat,
    content: string,
    operation: (url: string) => Promise<T>,
  ): Promise<T>
}

/** 在隔离打印会话内提供短地址；不落盘、不监听端口，也不转发外部请求。 */
export function createPrintContentSession(
  session: Pick<Session, 'protocol' | 'webRequest'>,
  allowOtherRequest: (
    request: Electron.OnBeforeRequestListenerDetails,
  ) => boolean,
): PrintContentSession {
  let disposed = false
  const active = new Map<
    string,
    { body: Buffer<ArrayBuffer>; type: string; webContentsId: number }
  >()
  session.protocol.handle('https', (request) => {
    const content = active.get(request.url)
    if (request.method !== 'GET' || !content) {
      return new Response(null, { status: 404 })
    }
    return new Response(content.body, {
      headers: {
        'cache-control': 'no-store',
        'content-length': String(content.body.byteLength),
        'content-type': content.type,
        'x-content-type-options': 'nosniff',
      },
    })
  })
  try {
    session.webRequest.onBeforeRequest((request, callback) => {
      const content = active.get(request.url)
      callback({
        cancel: content
          ? request.method !== 'GET' ||
            content.webContentsId !== request.webContentsId
          : !allowOtherRequest(request),
      })
    })
  } catch (cause) {
    try {
      session.protocol.unhandle('https')
    } catch (cleanupError) {
      throw new AggregateError([cause, cleanupError], '回滚打印内容协议失败', {
        cause: cleanupError,
      })
    }
    throw cause
  }

  return {
    dispose(): void {
      if (disposed) {
        return
      }
      disposed = true
      active.clear()
      try {
        session.webRequest.onBeforeRequest(null)
      } finally {
        session.protocol.unhandle('https')
      }
    },
    async use<T>(
      webContentsId: number,
      format: PrintContentFormat,
      content: string,
      operation: (url: string) => Promise<T>,
    ): Promise<T> {
      if (disposed) {
        throw new Error('Print content session is disposed')
      }
      const url = `https://${randomUUID()}.print-content.invalid/output.${format}`
      const body = Buffer.from(content, format === 'pdf' ? 'base64' : 'utf8')
      active.set(url, { body, type: mediaTypes[format], webContentsId })
      try {
        return await operation(url)
      } finally {
        active.delete(url)
      }
    },
  }
}
