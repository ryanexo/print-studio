import type { TextTransport, TransportListener } from '../../rpc/transport.js'

import { TransportUnavailable } from '../../sdk/client/errors.js'

const closeCodes = { internal: 4011, policy: 4008, protocol: 4002 }

/** 打开浏览器 WebSocket，并将事件转换为文本传输。 */
export function openBrowserWebSocket(
  url: string,
  signal: AbortSignal,
): Promise<TextTransport> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const socket = new WebSocket(url)
    let listener: TransportListener | undefined
    let opened = false
    let closed = false

    function finish(error: unknown): void {
      if (closed) {
        return
      }

      closed = true
      signal.removeEventListener('abort', abort)
      socket.onmessage = null
      socket.onopen = null
      socket.onclose = null
      socket.onerror = null

      if (opened) {
        const subscription = listener
        listener = undefined
        subscription?.close()
      } else {
        reject(error)
      }
    }

    function abort(): void {
      finish(signal.reason)
      socket.close()
    }

    const transport: TextTransport = {
      close(reason) {
        if (reason) {
          socket.close(closeCodes[reason.kind], reason.message)
        } else {
          socket.close()
        }
      },
      send(text) {
        if (socket.readyState !== WebSocket.OPEN) {
          throw new TransportUnavailable()
        }

        socket.send(text)
      },
      subscribe(subscription) {
        listener = subscription

        if (closed) {
          queueMicrotask(() => {
            if (listener === subscription) {
              listener = undefined
              subscription.close()
            }
          })
        }

        return () => {
          if (listener === subscription) {
            listener = undefined
          }
        }
      },
    }

    signal.addEventListener('abort', abort, { once: true })
    socket.onopen = () => {
      opened = true
      signal.removeEventListener('abort', abort)
      resolve(transport)
    }
    socket.onclose = () => finish(new TransportUnavailable())
    socket.onerror = () => {
      finish(new TransportUnavailable())
      socket.close()
    }
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') {
        transport.close({ kind: 'protocol', message: 'Text messages only' })
        return
      }

      listener?.message(event.data)
    }
  })
}
