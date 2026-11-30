import type {
  TextTransport,
  TransportCloseReason,
  TransportListener,
} from './types'

interface Endpoint {
  closed: boolean
  listener?: TransportListener
  peer?: Endpoint
}

function deliverToPeer(endpoint: Endpoint, text: string): void {
  const peer = endpoint.peer
  if (!peer || endpoint.closed || peer.closed) {
    throw new Error('Transport closed')
  }
  peer.listener?.message(text)
}

function closeEndpoint(
  endpoint: Endpoint,
  reason?: TransportCloseReason,
): void {
  if (endpoint.closed) {
    return
  }
  endpoint.closed = true
  endpoint.listener?.close(reason)
  if (endpoint.peer && !endpoint.peer.closed) {
    endpoint.peer.closed = true
    endpoint.peer.listener?.close(reason)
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
  disconnect(reason?: TransportCloseReason): void
  /** 服务端侧传输；接入服务端运行时。 */
  server: TextTransport
} {
  const clientEndpoint: Endpoint = { closed: false }
  const serverEndpoint: Endpoint = { closed: false }
  clientEndpoint.peer = serverEndpoint
  serverEndpoint.peer = clientEndpoint

  return {
    client: createEndpointTransport(clientEndpoint),
    disconnect(reason?: TransportCloseReason) {
      closeEndpoint(clientEndpoint, reason)
    },
    server: createEndpointTransport(serverEndpoint),
  }
}

function createEndpointTransport(endpoint: Endpoint): TextTransport {
  return {
    bufferedBytes: () => 0,
    close: (reason) => closeEndpoint(endpoint, reason),
    send: (text) => deliverToPeer(endpoint, text),
    subscribe(listener) {
      if (endpoint.closed) {
        listener.close()
        return () => undefined
      }
      endpoint.listener = listener
      return () => {
        if (endpoint.listener === listener) endpoint.listener = undefined
      }
    },
  }
}
