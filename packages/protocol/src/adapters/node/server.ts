import type { IncomingMessage, Server } from 'node:http'
import type { Socket } from 'node:net'
import type { WebSocket } from 'ws'

import { createServer as createHttpServer } from 'node:http'
import { WebSocketServer } from 'ws'

import type { ProtocolServer } from '../../server/service.ts'
import type {
  TextTransport,
  TransportClose,
  TransportListener,
} from '../../transport/types.ts'

import { fromCloseCode, toCloseCode } from '../close-codes.ts'
import { isOriginAllowed, originOf } from './origin.ts'

/** 连接服务器选项。 */
export interface ConnectionServerOptions {
  /** 浏览器来源白名单或判定函数；省略或使用空白名单时拒绝所有来源。 */
  allowedOrigins?: ((origin: string) => boolean) | readonly string[]
  /** 是否允许缺少 Origin 的非浏览器客户端；默认 false。 */
  allowNoOrigin?: boolean
  /** 可选的精确 Host 头，用于约束固定监听地址的升级请求。 */
  authority?: string
  /** 诊断输出。 */
  diagnostics?: (message: string, error?: unknown) => void
  /** 监听地址；默认 `127.0.0.1`。 */
  host?: string
  /** WebSocket 路径；默认 `/print`。 */
  path?: string
  /** 监听端口；提供 `server` 时忽略。 */
  port?: number
  /** 复用的 HTTP(S) server；省略时内部创建并监听 `port`。 */
  server?: Server
}

/** 连接服务器句柄。 */
export interface ConnectionServer {
  /**
   * 关闭服务器并断开全部连接。
   */
  close(): Promise<void>
  /** 当前接入的连接数。 */
  get connections(): number
  /** 底层 HTTP server。 */
  readonly http: Server
}

/**
 * 将通信服务接入 Node HTTP(S) + WebSocket。升级时校验来源白名单，
 * 接入后由服务的连接运行时处理协议；消息大小与并发限制在运行时执行。
 *
 * @param service - 已装配扩展与处理器的通信服务。
 * @param options - 服务器选项。
 * @returns 服务器句柄。
 * @example
 * ```ts
 * const server = createConnectionServer(service, {
 *   port: 8722,
 *   allowedOrigins: ['https://app.example.com'],
 * })
 * await server.close()
 * ```
 */
export function createConnectionServer(
  service: ProtocolServer,
  options: ConnectionServerOptions = {},
): ConnectionServer {
  const path = options.path ?? '/print'
  const sockets = new Set<WebSocket>()
  const ws = new WebSocketServer({
    maxPayload: service.limits.maxMessageBytes,
    noServer: true,
    perMessageDeflate: false,
  })

  const http =
    options.server ??
    createHttpServer((_request, response) => {
      response.statusCode = 426
      response.end('Upgrade Required')
    })

  const onUpgrade = (
    request: IncomingMessage,
    socket: Socket,
    head: Buffer,
  ) => {
    if (!request.url || request.url.split('?')[0] !== path) {
      socket.destroy()
      return
    }
    const origin = originOf(request)
    const allowed = options.allowedOrigins
    let originAllowed = false
    try {
      originAllowed = isOriginAllowed(origin, allowed, options.allowNoOrigin)
    } catch (error) {
      options.diagnostics?.('Origin validation failed', error)
    }
    if (
      (options.authority !== undefined &&
        request.headers.host !== options.authority) ||
      !originAllowed
    ) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
      socket.destroy()
      return
    }
    ws.handleUpgrade(request, socket, head, (client) => {
      sockets.add(client)
      client.on('close', () => sockets.delete(client))
      const transport = wrapWebSocket(client, service.limits.maxSendBufferBytes)
      service.handleConnection(transport, { origin })
    })
  }
  http.on('upgrade', onUpgrade)

  if (!options.server) {
    http.listen(options.port ?? 0, options.host ?? '127.0.0.1')
  }

  return {
    close() {
      http.off('upgrade', onUpgrade)
      for (const client of sockets) {
        client.terminate()
      }
      sockets.clear()
      return new Promise((resolve, reject) => {
        ws.close(() => {
          if (options.server) {
            resolve()
            return
          }
          http.close((error) => {
            if (error) {
              reject(error)
              return
            }
            resolve()
          })
        })
      })
    },
    get connections() {
      return sockets.size
    },
    http,
  }
}

function wrapWebSocket(
  client: WebSocket,
  maxSendBufferBytes: number,
): TextTransport {
  let listener: TransportListener | undefined
  client.on('message', (data, isBinary) => {
    if (isBinary) {
      listener?.close({
        kind: 'protocol',
        message: 'binary frames unsupported',
      })
      client.close(1003, 'binary frames unsupported')
      return
    }
    listener?.message(data.toString('utf8'))
  })
  client.on('close', (code, reason) => {
    listener?.close(fromCloseCode(code, reason.toString('utf8')))
  })
  client.on('error', () => {
    listener?.close({ kind: 'internal', message: 'transport error' })
  })
  return {
    close(reason?: TransportClose) {
      const mapped = toCloseCode(reason)
      try {
        client.close(mapped.code, mapped.reasonText)
      } catch {
        client.terminate()
      }
    },
    send(text: string) {
      if (client.readyState !== client.OPEN)
        throw new Error('WebSocket is not open')
      if (
        client.bufferedAmount + Buffer.byteLength(text) >
        maxSendBufferBytes
      ) {
        client.terminate()
        throw new Error('WebSocket send buffer limit reached')
      }
      client.send(text)
    },
    subscribe(subscribed: TransportListener) {
      listener = subscribed
      return () => {
        if (listener === subscribed) {
          listener = undefined
        }
      }
    },
  }
}
