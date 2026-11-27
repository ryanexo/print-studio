import type {
  OpenTransport,
  TextTransport,
  TransportListener,
} from '../../transport/types.ts'

import { fromCloseCode, toCloseCode } from '../close-codes.ts'

/**
 * 创建基于浏览器 `WebSocket` 的传输打开器。
 *
 * @param url - WebSocket 服务地址（`ws://` 或 `wss://`）。
 * @param options - 打开选项；`timeoutMs` 为打开超时毫秒数（默认 10000），
 *   `maxSendBufferBytes` 为发送缓冲上限。
 * @returns 传输打开器。
 * @example
 * ```ts
 * const client = new ProtocolClient({
 *   open: createWebSocketOpen('wss://host.example/print', { timeoutMs: 5000 }),
 * })
 * ```
 */
export function createWebSocketOpen(
  url: string,
  options: { maxSendBufferBytes?: number; timeoutMs?: number } = {},
): OpenTransport {
  return (signal: AbortSignal) =>
    openWebSocket(
      url,
      options.timeoutMs ?? 10000,
      signal,
      options.maxSendBufferBytes ?? 10 * 1024 * 1024,
    )
}

function openWebSocket(
  url: string,
  timeoutMs: number,
  signal: AbortSignal,
  maxSendBufferBytes: number,
): Promise<TextTransport> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Open aborted'))
      return
    }
    const socket = new WebSocket(url)
    let listener: TransportListener | undefined
    let settled = false

    const timeout = setTimeout(() => {
      cleanup(new Error('WebSocket open timed out'))
    }, timeoutMs)

    function cleanup(error?: Error): void {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      socket.onopen = null
      socket.onerror = null
      socket.onclose = null
      socket.onmessage = null
      try {
        socket.close()
      } catch {
        // 已关闭的 socket 关闭操作无效。
      }
      if (error) {
        reject(error)
      }
    }

    socket.onopen = () => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      socket.onmessage = (event) => {
        if (typeof event.data === 'string') {
          listener?.message(event.data)
          return
        }
        listener?.close({
          kind: 'protocol',
          message: 'binary frames unsupported',
        })
        socket.close(1003, 'binary frames unsupported')
      }
      socket.onclose = (event) => {
        listener?.close(fromCloseCode(event.code, event.reason))
      }
      socket.onerror = () => {
        listener?.close({ kind: 'internal', message: 'transport error' })
      }
      const transport: TextTransport = {
        close(reason) {
          const mapped = toCloseCode(reason)
          try {
            socket.close(mapped.code, mapped.reasonText)
          } catch {
            // 已关闭的 socket 关闭操作无效。
          }
        },
        send(text) {
          if (socket.readyState !== WebSocket.OPEN)
            throw new Error('WebSocket is not open')
          if (
            socket.bufferedAmount + new TextEncoder().encode(text).length >
            maxSendBufferBytes
          ) {
            socket.close(1008, 'send buffer limit')
            throw new Error('WebSocket send buffer limit reached')
          }
          socket.send(text)
        },
        subscribe(subscribed) {
          listener = subscribed
          return () => {
            if (listener === subscribed) {
              listener = undefined
            }
          }
        },
      }
      signal.addEventListener('abort', () => transport.close(), { once: true })
      resolve(transport)
    }
    socket.onerror = () => {
      cleanup(new Error('WebSocket failed to open'))
    }
    socket.onclose = (event) => {
      cleanup(new Error(`WebSocket closed before open (code ${event.code})`))
    }
    signal.addEventListener(
      'abort',
      () => {
        cleanup(new Error('Open aborted'))
      },
      { once: true },
    )
  })
}
