import { randomBytes, randomInt } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { isIP } from 'node:net'
import { WebSocketServer } from 'ws'

import type {
  DesktopServiceOptions,
  PairingCode,
  ServiceSnapshot,
} from './sdk/server/types.js'

import { parseOrigin } from './adapters/node/origin.js'
import { bindNodeWebSocket } from './adapters/node/websocket.js'
import { SOCKET_PATH } from './adapters/websocket-defaults.js'
import { resolveServiceLimits } from './protocol/limits.js'
import { createErrorReporter } from './sdk/diagnostics.js'
import { createDesktopService } from './sdk/server/service.js'

export { parseOrigin } from './adapters/node/origin.js'
export {
  DEFAULT_HOST,
  DEFAULT_PORT,
  MAX_MESSAGE_BYTES,
  SOCKET_PATH,
} from './adapters/websocket-defaults.js'
export type {
  TextTransport,
  TransportClose,
  TransportListener,
} from './rpc/transport.js'
export { createDesktopService } from './sdk/server/service.js'
export type {
  DesktopService,
  DesktopServiceOptions,
  PairingCode,
  PrintOperations,
  ServiceSnapshot,
  TrustRecord,
  TrustStore,
} from './sdk/server/types.js'

/** HTTP(S) 监听参数和宿主提供的打印能力。 */
export interface ConnectionServerOptions extends Omit<
  DesktopServiceOptions,
  'generatePairingCode' | 'generateSubmissionToken'
> {
  /** 允许发起连接的规范化网页来源。空数组接受所有通过 `parseOrigin()` 校验的来源。 */
  allowedOrigins: readonly string[]
  /** 监听的 IPv4 或 IPv6 地址。仅 `127.0.0.1` 和 `::1` 可省略 TLS。 */
  host: string
  /** 监听端口，必须为 1–65535 的整数。 */
  port: number
  /** HTTPS 监听使用的证书与私钥内容，配置后客户端通过 `wss:` 连接。 */
  tls?: { cert: Buffer | string; key: Buffer | string }
}

/** Node 服务的管理快照及 WebSocket 连接地址。 */
export interface ConnectionServerSnapshot extends ServiceSnapshot {
  /** 按配置的监听地址、端口及 WebSocket 路径构造的连接地址。 */
  url: string
}

/** Node WebSocket 服务的管理句柄。 */
export interface ConnectionServer {
  /**
   * 停止接入并关闭现有会话和监听器。重复调用共享关闭操作。
   *
   * @returns 监听器关闭后兑现。
   * @throws Node 监听器关闭失败时，Promise 拒绝。
   */
  close(): Promise<void>
  /**
   * 创建六位数字配对码，替换上一枚有效码。
   *
   * @returns 供桌面界面展示的验证码及其过期时间。
   * @throws 服务已关闭时抛出错误。
   */
  createPairing(): PairingCode
  /** 读取管理快照，包含认证连接、配对、授权和 WebSocket 地址。 */
  info(): ConnectionServerSnapshot
  /**
   * 通知指定信任的任务发生变化；该信任下已订阅的连接会按连接节流收到 `jobs.changed` 事件。
   * @param trustId - 任务所属的信任记录 ID。
   */
  publishJobsChanged(trustId: string): void
  /**
   * 撤销授权并断开该授权下的连接。
   *
   * @param id - 来自 `info().trusts` 的信任记录 ID。
   * @throws 宿主信任存储抛出的异常会传播给调用方。
   */
  revoke(id: string): void
}

/**
 * 启动 Node WebSocket 打印服务。入口按配置验证 `Host`、路径和网页来源，再将连接交给 SDK。
 *
 * @param options - 监听地址、来源允许列表、可选 TLS 配置及宿主打印能力。
 * @returns 监听成功后兑现为服务管理句柄，用 `info().url` 获取连接地址。
 * @throws 地址、来源、TLS 或协议配置无效，或监听失败时，Promise 拒绝。
 * @example
 * ```ts
 * const server = await createConnectionServer({
 *   ...desktopOptions,
 *   allowedOrigins: ['http://localhost:5173'],
 *   host: '127.0.0.1',
 *   port: 17890,
 * })
 * console.log(server.info().url)
 * ```
 */
export async function createConnectionServer(
  options: ConnectionServerOptions,
): Promise<ConnectionServer> {
  const { host, port, tls } = options
  const limits = resolveServiceLimits(options.limits)
  if (!isIP(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid listen address')
  }
  if (!tls && host !== '127.0.0.1' && host !== '::1') {
    throw new Error('TLS is required for non-loopback listeners')
  }
  const authority = `${host.includes(':') ? `[${host}]` : host}:${port}`
  const url = `${tls ? 'wss' : 'ws'}://${authority}${SOCKET_PATH}`
  const allowedOrigins = new Set(options.allowedOrigins.map(parseOrigin))
  const report = createErrorReporter(options.onError)
  const service = createDesktopService({
    ...options,
    generatePairingCode: () => String(randomInt(0, 1_000_000)).padStart(6, '0'),
    generateSubmissionToken: () => randomBytes(32).toString('base64url'),
    limits,
  })
  const server = tls ? createHttpsServer(tls) : createHttpServer()
  const sockets = new WebSocketServer({
    maxPayload: limits.maxMessageBytes,
    noServer: true,
    perMessageDeflate: false,
  })
  let closing: Promise<void> | undefined

  server.on('request', (_request, response) => {
    response.writeHead(404, { 'Cache-Control': 'no-store' })
    response.end()
  })
  server.on('upgrade', (request, socket, head) => {
    let origin: string
    try {
      origin = parseOrigin(request.headers.origin ?? '')
      if (
        closing ||
        request.headers.host !== authority ||
        request.url !== SOCKET_PATH ||
        (allowedOrigins.size > 0 && !allowedOrigins.has(origin)) ||
        sockets.clients.size >= limits.maxConnections
      ) {
        throw new Error('Connection rejected')
      }
    } catch {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    sockets.handleUpgrade(request, socket, head, (websocket) => {
      try {
        service.accept(origin, bindNodeWebSocket(websocket))
      } catch (error) {
        report(error)
        websocket.terminate()
      }
    })
  })

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, () => {
        server.off('error', reject)
        resolve()
      })
    })
  } catch (error) {
    service.close()
    sockets.close()
    throw error
  }
  server.on('error', report)

  return {
    close() {
      if (closing) {
        return closing
      }
      closing = Promise.resolve().then(() => {
        for (const socket of sockets.clients) {
          socket.terminate()
        }
        sockets.close()
        return new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error)
            } else {
              resolve()
            }
          })
          // 关闭仍在处理 HTTP 请求或保持空闲的连接，避免它们拖住监听器。
          server.closeAllConnections()
        })
      })
      service.close()
      return closing
    },
    createPairing: service.createPairing,
    info() {
      return { ...service.info(), url }
    },
    publishJobsChanged: service.publishJobsChanged,
    revoke: service.revoke,
  }
}
