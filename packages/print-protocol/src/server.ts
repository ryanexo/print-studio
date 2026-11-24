import { randomInt } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { isIP } from 'node:net'
import { WebSocket, WebSocketServer } from 'ws'

import type {
  Method,
  Params,
  PrinterInfo,
  PrintJob,
  PrintRequest,
  Response,
  Result,
} from './index.js'

import {
  MAX_REQUEST_BYTES,
  methods,
  PAIRING_TTL_MS,
  parseRequest,
  PROTOCOL_VERSION,
  ProtocolError,
  requestId,
  SOCKET_PATH,
} from './index.js'

/** 客户端持久保存的网页授权信息。 */
export interface TrustRecord {
  account: string
  createdAt: number
  id: string
  origin: string
}

/** 信任凭据由宿主生成、保存及撤销。 */
export interface TrustStore {
  add(origin: string, account: string): { record: TrustRecord; token: string }
  authenticate(origin: string, token: string): TrustRecord | undefined
  list(): TrustRecord[]
  remove(id: string): void
}

/** 监听参数及宿主提供的配对、凭据和打印操作。 */
export interface ConnectionServerOptions {
  allowedOrigins: readonly string[]
  approve: (request: { account: string; origin: string }) => Promise<boolean>
  getJob: (trustId: string, id: string) => null | PrintJob
  host: string
  listPrinters: () => Promise<PrinterInfo[]>
  log?: (message: string) => void
  onError?: (error: unknown) => void
  port: number
  service: { name: string; version: string }
  submitJob: (trustId: string, request: PrintRequest) => PrintJob
  tls?: { cert: Buffer | string; key: Buffer | string }
  trust: TrustStore
}

interface Session {
  origin: string
  ready: boolean
  record?: TrustRecord
  waitingForApproval: boolean
}

type Handlers = {
  [M in Method]: (params: Params<M>) => Promise<Result<M>> | Result<M>
}

const MAX_ATTEMPTS = 5
const MAX_CONNECTIONS = 100
const AUTH_TIMEOUT_MS = PAIRING_TTL_MS + 30_000

/** 接受 HTTPS 来源以及供本机开发使用的 HTTP 回环来源。 */
export function parseOrigin(value: string): string {
  const url = new URL(value)
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (
    url.origin !== value ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
  ) {
    throw new Error('Invalid web origin')
  }
  return url.origin
}

/** 创建来源受限的桌面协议服务。 */
export async function createConnectionServer(options: ConnectionServerOptions) {
  const { host, port, trust } = options
  if (!isIP(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid listen address')
  }
  if (!options.tls && host !== '127.0.0.1' && host !== '::1') {
    throw new Error('TLS is required for non-loopback listeners')
  }
  const authority = `${host.includes(':') ? `[${host}]` : host}:${port}`
  const url = `${options.tls ? 'wss' : 'ws'}://${authority}${SOCKET_PATH}`
  const allowedOrigins = new Set(options.allowedOrigins.map(parseOrigin))
  const service = methods.hello.result({
    ...options.service,
    protocol: PROTOCOL_VERSION,
  })
  const server = options.tls
    ? createHttpsServer(options.tls)
    : createHttpServer()
  const sockets = new WebSocketServer({
    maxPayload: MAX_REQUEST_BYTES,
    noServer: true,
    perMessageDeflate: false,
  })
  const sessions = new Map<WebSocket, Session>()
  let pairing:
    | undefined
    | { attempts: number; code: string; expiresAt: number; pending: boolean }
  let lastHeartbeat: null | number = null
  let running = true

  server.on('request', (_request, response) => {
    response.writeHead(404, { 'Cache-Control': 'no-store' })
    response.end()
  })
  server.on('upgrade', (request, socket, head) => {
    let origin: string
    try {
      origin = parseOrigin(request.headers.origin ?? '')
      if (
        request.headers.host !== authority ||
        request.url !== SOCKET_PATH ||
        (allowedOrigins.size > 0 && !allowedOrigins.has(origin)) ||
        sessions.size >= MAX_CONNECTIONS
      ) {
        throw new Error('Connection rejected')
      }
    } catch {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    sockets.handleUpgrade(request, socket, head, (websocket) => {
      attach(websocket, origin)
    })
  })

  function attach(socket: WebSocket, origin: string): void {
    const session: Session = { origin, ready: false, waitingForApproval: false }
    sessions.set(socket, session)
    const authTimer = setTimeout(() => {
      if (!session.record) {
        socket.close(1008, 'Authentication timed out')
      }
    }, AUTH_TIMEOUT_MS)
    socket.on('close', () => {
      clearTimeout(authTimer)
      sessions.delete(socket)
      options.log?.(`网页断开：${origin}`)
    })
    socket.on('error', () => socket.terminate())
    const handlers = createHandlers(socket, session)
    socket.on('message', (bytes, binary) => {
      if (binary) {
        socket.close(1003, 'Text messages only')
        return
      }
      void handleMessage(socket, session, handlers, bytes.toString()).catch(
        (error: unknown) => {
          options.onError?.(error)
          socket.close(1011, 'Request failed')
        },
      )
    })
    options.log?.(`网页连接：${origin}`)
  }

  function createHandlers(socket: WebSocket, session: Session): Handlers {
    function owner(): string {
      if (!session.record) {
        throw new ProtocolError('AUTHENTICATION_REQUIRED')
      }
      return session.record.id
    }

    function ensureUnauthenticated(): void {
      if (session.record || session.waitingForApproval) {
        throw new ProtocolError('ALREADY_AUTHENTICATED')
      }
    }

    return {
      authenticate({ token }) {
        ensureUnauthenticated()
        const record = trust.authenticate(session.origin, token)
        if (!record) {
          throw new ProtocolError('AUTHENTICATION_FAILED')
        }
        session.record = record
        options.log?.(`认证成功：${session.origin}`)
        return { trustId: record.id }
      },
      hello({ protocol }) {
        if (protocol !== PROTOCOL_VERSION) {
          throw new ProtocolError('PROTOCOL_MISMATCH')
        }
        session.ready = true
        return service
      },
      'jobs.get'({ id }) {
        const job = options.getJob(owner(), id)
        if (!job) {
          throw new ProtocolError('JOB_NOT_FOUND')
        }
        return job
      },
      'jobs.submit'({ request }) {
        return options.submitJob(owner(), request)
      },
      async pair({ account, code }) {
        ensureUnauthenticated()
        const active = pairing
        if (!active || active.expiresAt <= Date.now() || active.pending) {
          throw new ProtocolError('PAIRING_INVALID')
        }
        if (code !== active.code) {
          active.attempts++
          if (active.attempts >= MAX_ATTEMPTS) {
            pairing = undefined
          }
          throw new ProtocolError('PAIRING_INVALID')
        }
        active.pending = true
        session.waitingForApproval = true
        try {
          const approved = await options.approve({
            account,
            origin: session.origin,
          })
          if (
            !running ||
            pairing !== active ||
            active.expiresAt <= Date.now() ||
            socket.readyState !== WebSocket.OPEN
          ) {
            throw new ProtocolError('PAIRING_EXPIRED')
          }
          if (!approved) {
            throw new ProtocolError('PAIRING_DECLINED')
          }
          const { record, token } = trust.add(session.origin, account)
          session.record = record
          options.log?.(`配对成功：${session.origin}`)
          return { token, trustId: record.id }
        } finally {
          session.waitingForApproval = false
          if (pairing === active) {
            pairing = undefined
          }
        }
      },
      ping() {
        owner()
        lastHeartbeat = Date.now()
        return { time: lastHeartbeat }
      },
      'printers.list'() {
        owner()
        return options.listPrinters()
      },
      status() {
        owner()
        return { ...service, lastHeartbeat }
      },
    }
  }

  async function dispatch<M extends Method>(
    method: M,
    params: unknown,
    handlers: Handlers,
  ) {
    const decoded = methods[method].params(params) as Params<M>
    return methods[method].result(await handlers[method](decoded))
  }

  async function handleMessage(
    socket: WebSocket,
    session: Session,
    handlers: Handlers,
    raw: string,
  ): Promise<void> {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      socket.close(1002, 'Invalid request')
      return
    }
    const id = requestId(parsed)
    if (!id) {
      socket.close(1002, 'Invalid request ID')
      return
    }
    let response: Response
    try {
      const { method, params } = parseRequest(parsed)
      if (!session.ready && method !== 'hello') {
        throw new ProtocolError('HANDSHAKE_REQUIRED')
      }
      const result = await dispatch(method, params, handlers)
      response = { id, ok: true, result }
    } catch (error) {
      if (!(error instanceof ProtocolError)) {
        options.onError?.(error)
      }
      const failure =
        error instanceof ProtocolError
          ? error
          : new ProtocolError('INTERNAL_ERROR')
      response = {
        error: { code: failure.code, message: failure.message },
        id,
        ok: false,
      }
    }
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(response))
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      server.off('error', reject)
      resolve()
    })
  })
  server.on('error', (error) => options.onError?.(error))

  let closing: Promise<void> | undefined
  return {
    /** 关闭服务及连接，失效尚未使用的配对码。 */
    close(): Promise<void> {
      if (closing) {
        return closing
      }
      running = false
      pairing = undefined
      for (const socket of sessions.keys()) {
        socket.terminate()
      }
      closing = new Promise((resolve, reject) => {
        sockets.close()
        server.close((error) => {
          if (error) {
            reject(error)
          } else {
            resolve()
          }
        })
      })
      return closing
    },
    /** 生成面向下一次配对的一次性验证码。 */
    createPairing() {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      const expiresAt = Date.now() + PAIRING_TTL_MS
      pairing = { attempts: 0, code, expiresAt, pending: false }
      return { code, expiresAt }
    },
    /** 返回管理端可见的连接和信任快照。 */
    info() {
      return {
        connections: [...sessions.values()].filter((session) => session.record)
          .length,
        lastHeartbeat,
        pairing:
          pairing && pairing.expiresAt > Date.now()
            ? { code: pairing.code, expiresAt: pairing.expiresAt }
            : null,
        trusts: trust.list().map(({ account, createdAt, id, origin }) => {
          return { account, createdAt, id, origin }
        }),
        url,
      }
    },
    /** 撤销信任并断开对应的现有连接。 */
    revoke(id: string) {
      const record = trust.list().find((entry) => entry.id === id)
      trust.remove(id)
      if (record) {
        options.log?.(`撤销信任：${record.origin}`)
      }
      for (const [socket, session] of sessions) {
        if (session.record?.id === id) {
          delete session.record
          socket.close(1008, 'Trust revoked')
        }
      }
    },
  }
}
