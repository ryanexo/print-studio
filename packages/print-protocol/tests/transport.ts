import type {
  TextTransport,
  TransportClose,
  TransportListener,
} from '../src/rpc/transport.js'

/** 创建一对不依赖 WebSocket 的测试连接；关闭时把关闭原因转交给两端的监听器。 */
export function memoryTransport(): [TextTransport, TextTransport] {
  const listeners: (TransportListener | undefined)[] = []
  let closed = false

  function endpoint(index: number): TextTransport {
    return {
      close(reason?: TransportClose) {
        if (!closed) {
          closed = true
          for (const listener of listeners) {
            listener?.close(reason)
          }
        }
      },
      send(text) {
        if (closed) {
          throw new Error('Closed test transport')
        }
        listeners[1 - index]?.message(text)
      },
      subscribe(listener) {
        listeners[index] = listener
        return () => {
          listeners[index] = undefined
        }
      },
    }
  }

  return [endpoint(0), endpoint(1)]
}
