import type {
  TextTransport,
  TransportClose,
  TransportListener,
} from './types.ts'

interface Side {
  closed: boolean
  listener?: TransportListener
  peer?: Side
}

function sendFrom(side: Side, text: string): void {
  const peer = side.peer
  if (!peer || side.closed || peer.closed) {
    throw new Error('Transport closed')
  }
  peer.listener?.message(text)
}

function closeSide(side: Side, reason?: TransportClose): void {
  if (side.closed) {
    return
  }
  side.closed = true
  side.listener?.close(reason)
  if (side.peer && !side.peer.closed) {
    side.peer.closed = true
    side.peer.listener?.close(reason)
  }
}

/**
 * 创建一对内存直连的文本传输。消息同步送达对端，用于测试与嵌入式装配。
 *
 * @returns 客户端侧与服务端侧传输，以及整对断开的入口。
 * @example
 * ```ts
 * const pair = createLoopbackPair()
 * pair.client.subscribe({ message: (t) => console.log(t), close: () => {} })
 * pair.server.send('{"hello":true}')
 * ```
 */
export function createLoopbackPair(): {
  /** 客户端侧传输；交给客户端运行时订阅与发送。 */
  client: TextTransport
  /** 断开整对连接；原因同时通知两侧监听器。 */
  disconnect(reason?: TransportClose): void
  /** 服务端侧传输；接入服务端运行时。 */
  server: TextTransport
} {
  const clientSide: Side = { closed: false }
  const serverSide: Side = { closed: false }
  clientSide.peer = serverSide
  serverSide.peer = clientSide

  const client: TextTransport = {
    close: (reason?: TransportClose) => closeSide(clientSide, reason),
    send: (text: string) => sendFrom(clientSide, text),
    subscribe(listener: TransportListener) {
      clientSide.listener = listener
      return () => {
        if (clientSide.listener === listener) {
          clientSide.listener = undefined
        }
      }
    },
  }
  const server: TextTransport = {
    close: (reason?: TransportClose) => closeSide(serverSide, reason),
    send: (text: string) => sendFrom(serverSide, text),
    subscribe(listener: TransportListener) {
      serverSide.listener = listener
      return () => {
        if (serverSide.listener === listener) {
          serverSide.listener = undefined
        }
      }
    },
  }

  return {
    client,
    disconnect(reason?: TransportClose) {
      closeSide(clientSide, reason)
    },
    server,
  }
}
