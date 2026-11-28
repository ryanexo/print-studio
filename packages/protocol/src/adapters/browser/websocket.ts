import type {
  OpenTransport,
  TextTransport,
  TransportClose,
  TransportListener,
} from '../../transport/types.ts'

import { exceedsByteLimit } from '../../transport/utf8.ts'
import { fromCloseCode } from '../close-codes.ts'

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
    let opened = false
    let finished = false
    const timeout = setTimeout(
      () => finish(new Error('WebSocket open timed out')),
      timeoutMs,
    )

    function finish(error?: Error, reason?: TransportClose): void {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      socket.onopen = null
      socket.onerror = null
      socket.onclose = null
      socket.onmessage = null
      // 浏览器仅允许应用主动使用 1000 或自定义关闭码。关闭原因交给本地订阅者。
      socket.close()
      if (opened) listener?.close(reason)
      else reject(error ?? new Error('WebSocket closed before open'))
      listener = undefined
    }
    const abort = () => finish(new Error('Open aborted'))
    signal.addEventListener('abort', abort, { once: true })
    socket.onerror = () =>
      finish(new Error('WebSocket failed'), {
        kind: 'internal',
        message: 'transport error',
      })
    socket.onclose = (event) =>
      finish(
        new Error(`WebSocket closed before open (code ${event.code})`),
        fromCloseCode(event.code, event.reason),
      )
    socket.onopen = () => {
      opened = true
      clearTimeout(timeout)
      socket.onmessage = (event) => {
        if (typeof event.data === 'string') listener?.message(event.data)
        else
          finish(undefined, {
            kind: 'protocol',
            message: 'binary frames unsupported',
          })
      }
      resolve({
        close(reason) {
          finish(undefined, reason)
        },
        send(text) {
          if (finished || socket.readyState !== WebSocket.OPEN)
            throw new Error('WebSocket is not open')
          if (
            exceedsByteLimit(text, maxSendBufferBytes - socket.bufferedAmount)
          ) {
            finish(undefined, { kind: 'policy', message: 'send buffer limit' })
            throw new Error('WebSocket send buffer limit reached')
          }
          socket.send(text)
        },
        subscribe(subscribed) {
          if (finished) throw new Error('WebSocket is closed')
          listener = subscribed
          return () => {
            if (listener === subscribed) listener = undefined
          }
        },
      })
    }
  })
}
