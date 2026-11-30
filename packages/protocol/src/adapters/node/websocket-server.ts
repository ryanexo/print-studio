import type { Server as HttpServer, IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'
import type { WebSocket } from 'ws'

import { createServer as createHttpServer } from 'node:http'
import { WebSocketServer as WsServer } from 'ws'

import type { Server } from '../../server/server'
import type {
  TextTransport,
  TransportCloseReason,
  TransportListener,
} from '../../transport/types'

import { fromCloseCode, toCloseCode } from '../close-codes'
import { isOriginAllowed, readRequestOrigin } from './origin'

/** 连接服务器选项。 */
export interface WebSocketServerOptions {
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
  /** 复用的 HTTP(S) server；省略时内部创建并监听 `port`。 */
  httpServer?: HttpServer
  /** WebSocket 路径；默认 `/print`。 */
  path?: string
  /** 监听端口；提供 `httpServer` 时忽略。 */
  port?: number
}

/** 连接服务器句柄。 */
export interface WebSocketServerHandle {
  /**
   * 关闭服务器并断开全部连接。
   */
  close(): Promise<void>
  /** 当前接入的连接数。 */
  get connectionCount(): number
  /** 底层 HTTP server。 */
  readonly httpServer: HttpServer
}

/**
 * 将通信服务接入 Node HTTP(S) + WebSocket。升级时校验来源白名单，
 * 接入后由服务的连接运行时处理协议；消息大小与并发限制在运行时执行。
 *
 * @param server - 已装配扩展与处理器的通信服务。
 * @param options - 服务器选项。
 * @returns 服务器句柄。
 * @example
 * ```ts
 * const listener = createWebSocketServer(server, {
 *   port: 8722,
 *   allowedOrigins: ['https://app.example.com'],
 * })
 * await listener.close()
 * ```
 */
export function createWebSocketServer(
  server: Server,
  options: WebSocketServerOptions = {},
): WebSocketServerHandle {
  const path = options.path ?? '/print'
  const sockets = new Set<WebSocket>()
  const ws = new WsServer({
    maxPayload: server.limits.maxMessageBytes,
    noServer: true,
    perMessageDeflate: false,
  })

  const httpServer =
    options.httpServer ??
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
    const origin = readRequestOrigin(request)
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
      const transport = createSocketTransport(client)
      server.acceptConnection(transport, { origin })
    })
  }
  httpServer.on('upgrade', onUpgrade)

  if (!options.httpServer) {
    httpServer.listen(options.port ?? 0, options.host ?? '127.0.0.1')
  }

  return {
    close() {
      httpServer.off('upgrade', onUpgrade)
      for (const client of sockets) {
        client.terminate()
      }
      sockets.clear()
      return new Promise((resolve, reject) => {
        ws.close(() => {
          if (options.httpServer) {
            resolve()
            return
          }
          httpServer.close((error) => {
            if (error) {
              reject(error)
              return
            }
            resolve()
          })
        })
      })
    },
    get connectionCount() {
      return sockets.size
    },
    httpServer,
  }
}

function createSocketTransport(client: WebSocket): TextTransport {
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
    bufferedBytes: () => client.bufferedAmount,
    close(reason?: TransportCloseReason) {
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
