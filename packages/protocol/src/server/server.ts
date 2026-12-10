import type { ExtensionContract } from '../protocol/contract'
import type { ServerLimits } from '../protocol/limits'
import type { Timers } from '../runtime/timers'
import type { TextTransport, TransportCloseReason } from '../transport/types'
import type {
  Authenticate,
  ConnectionHandle,
  ExtensionHandlers,
  RegisteredExtension,
  RequestObservation,
  SessionInfo,
} from './types'

import { integer } from '../protocol/decode'
import { ExtensionRegistry } from '../protocol/extensions'
import {
  DEFAULT_SERVER_LIMITS,
  MAX_IN_FLIGHT_REQUESTS,
} from '../protocol/limits'
import { defaultTimers } from '../runtime/timers'
import { ServerConnection } from './connection'

/**
 * 通信服务选项。
 *
 * 未配置 `authenticate` 时必须显式设置 `allowUnauthenticated`，
 * 服务默认拒绝匿名会话。
 */
export interface ServerOptions {
  /** 允许未认证会话；仅在无认证钩子的嵌入式场景显式启用。 */
  allowUnauthenticated?: boolean
  /** 宿主认证钩子；提供后 `authenticated` 级别的方法要求会话已完成认证。 */
  authenticate?: Authenticate
  /** 诊断输出回调；用于处理器失败等内部故障。 */
  diagnostics?: (message: string, error?: unknown) => void
  /** 心跳探测配置；`intervalMs` 为探测间隔，`timeoutMs` 为无帧判定超时。 */
  heartbeat?: { intervalMs: number; timeoutMs: number }
  /** 通信预算；按字段覆盖 {@link DEFAULT_SERVER_LIMITS}。 */
  limits?: Partial<ServerLimits>
  /** 已认证连接数变化后调用；参数为当前数量。 */
  onAuthenticatedConnectionCountChanged?: (count: number) => void
  /** 连接接入后调用；参数为会话快照（尚未完成握手与认证）。 */
  onConnectionAccepted?: (session: Readonly<SessionInfo>) => void
  /** 会话终止并取消未完成的请求后，通知宿主回收会话资源。 */
  onConnectionClosed?: (
    session: Readonly<SessionInfo>,
    reason?: Readonly<TransportCloseReason>,
  ) => void
  /** 协议拒绝接入时通知宿主；未创建会话。 */
  onConnectionRejected?: (reason: 'CONNECTION_LIMIT' | 'SERVICE_CLOSED') => void
  /** 请求完成后观察服务端处理结果；回调异常不影响协议。 */
  onRequestCompleted?: (observation: Readonly<RequestObservation>) => void
  /** 计时实现；测试可注入虚拟时间。 */
  timers?: Timers
}

/**
 * 传输无关的通信服务；注册扩展与宿主处理器，管理连接与有界通信预算。
 *
 * 装配流程：构造服务 → 注册扩展与处理器 → 经适配器或 `acceptConnection`
 * 接入连接。接受首条连接后契约冻结；服务不保存业务数据。
 *
 * @example
 * ```ts
 * const server = new Server({ authenticate })
 * server.registerExtension(contract, handlers)
 * createWebSocketServer(server, {
 *   port: 8722,
 *   allowedOrigins: ['https://app.example.com'],
 * })
 * ```
 */
export class Server {
  /** 生效的通信预算；构造时校验并冻结。 */
  readonly limits: Readonly<ServerLimits>
  /** 生效的计时实现。 */
  readonly timers: Timers
  /** 握手向对端公布的预算快照。 */
  get advertisedLimits() {
    return {
      maxInFlightRequests: this.limits.maxInFlightRequests,
      maxMessageBytes: this.limits.maxMessageBytes,
    }
  }
  /** 统计已认证会话。 */
  get authenticatedConnectionCount(): number {
    return this.authenticatedConnections.size
  }
  /** 当前接入的连接数。 */
  get connectionCount(): number {
    return this.connections.size
  }
  private activeCoreRequests = 0
  private activeHandlers = 0
  private readonly activeHandlersByMethod = new Map<string, number>()
  private readonly authenticate?: Authenticate
  private readonly authenticatedConnections = new Set<ServerConnection>()
  private closed = false
  private readonly connections = new Set<ServerConnection>()
  private readonly diagnostics?: ServerOptions['diagnostics']
  private readonly extensions = new ExtensionRegistry<RegisteredExtension>()
  private readonly heartbeat: Readonly<{
    intervalMs: number
    timeoutMs: number
  }>

  private readonly onAuthenticatedConnectionCountChanged?: ServerOptions['onAuthenticatedConnectionCountChanged']

  private readonly onConnectionAccepted?: ServerOptions['onConnectionAccepted']

  private readonly onConnectionClosed?: ServerOptions['onConnectionClosed']

  private readonly onConnectionRejected?: ServerOptions['onConnectionRejected']

  private readonly onRequestCompleted?: ServerOptions['onRequestCompleted']

  private registrationClosed = false
  private sessionSequence = 0

  constructor(options: ServerOptions) {
    if (!options.authenticate && !options.allowUnauthenticated)
      throw new RangeError(
        'Authentication is required unless allowUnauthenticated is enabled',
      )
    this.authenticate = options.authenticate
    this.diagnostics = options.diagnostics
    this.onAuthenticatedConnectionCountChanged =
      options.onAuthenticatedConnectionCountChanged
    this.onConnectionAccepted = options.onConnectionAccepted
    this.onConnectionClosed = options.onConnectionClosed
    this.onConnectionRejected = options.onConnectionRejected
    this.onRequestCompleted = options.onRequestCompleted
    const v = { ...DEFAULT_SERVER_LIMITS, ...options.limits }
    this.limits = Object.freeze({
      maxConnections: integer(v.maxConnections, 1, 65536),
      maxGlobalInFlightRequests: integer(
        v.maxGlobalInFlightRequests,
        1,
        1000000,
      ),
      maxInFlightRequests: integer(
        v.maxInFlightRequests,
        1,
        MAX_IN_FLIGHT_REQUESTS,
      ),
      maxMessageBytes: integer(v.maxMessageBytes, 1, 2147483647),
      maxMethodInFlightRequests: integer(
        v.maxMethodInFlightRequests,
        1,
        1000000,
      ),
      maxSendBufferBytes: integer(v.maxSendBufferBytes, 1, 2147483647),
    })
    this.timers = options.timers ?? defaultTimers
    const heartbeat = options.heartbeat ?? {
      intervalMs: 15000,
      timeoutMs: 10000,
    }
    this.heartbeat = Object.freeze({
      intervalMs: integer(heartbeat.intervalMs, 1, 1073741823),
      timeoutMs: integer(heartbeat.timeoutMs, 1, 1073741823),
    })
  }

  /**
   * 接入一条已由适配器完成来源校验的连接。
   *
   * 服务已关闭或达到连接数上限时拒绝接入并关闭传输。
   *
   * @param transport - 已建立的文本传输。
   * @param meta - 会话元信息；`origin` 来自适配器的来源校验。
   * @returns 宿主可用的会话句柄；拒绝接入时返回 `undefined`。
   */
  acceptConnection(
    transport: TextTransport,
    meta: { origin?: string } = {},
  ): ConnectionHandle | undefined {
    if (this.closed || this.connections.size >= this.limits.maxConnections) {
      const code = this.closed ? 'SERVICE_CLOSED' : 'CONNECTION_LIMIT'
      try {
        transport.close({ kind: 'policy', message: 'connection limit reached' })
      } catch (error) {
        this.safeDiagnose('rejected transport close failed', error)
      }
      this.notify(
        this.onConnectionRejected,
        'connection rejection notification failed',
        code,
      )
      return undefined
    }
    this.registrationClosed = true
    const connection = new ServerConnection(
      transport,
      { id: `session-${++this.sessionSequence}`, origin: meta.origin },
      {
        authenticate: this.authenticate,
        diagnostics: this.diagnostics,
        findExtension: (id) => this.extensions.get(id),
        heartbeat: this.heartbeat,
        limits: this.advertisedLimits,
        maxMethodInFlightRequests: this.limits.maxMethodInFlightRequests,
        maxSendBufferBytes: this.limits.maxSendBufferBytes,
        onAuthenticated: (connection) => {
          this.authenticatedConnections.add(connection)
          this.notifyAuthenticatedConnectionCount()
        },
        onClose: (connection, session, reason) => {
          this.connections.delete(connection)
          if (this.authenticatedConnections.delete(connection)) {
            this.notifyAuthenticatedConnectionCount()
          }
          this.notify(
            this.onConnectionClosed,
            'connection close notification failed',
            session,
            reason && { ...reason },
          )
        },
        onRequestCompleted: this.onRequestCompleted,
        reserve: (method, core) => this.tryReserveHandler(method, core),
        timers: this.timers,
      },
    )
    const initialSession = this.onConnectionAccepted
      ? connection.session
      : undefined
    this.connections.add(connection)
    try {
      connection.start()
    } catch (error) {
      connection.close({ kind: 'internal', message: 'subscribe failed' })
      throw error
    }
    if (initialSession && this.connections.has(connection)) {
      this.notify(
        this.onConnectionAccepted,
        'connection accept notification failed',
        initialSession,
      )
    }
    return connection
  }

  /** 关闭全部连接并停止接入；已连接对端收到策略关闭原因。 */
  close(): void {
    this.closed = true
    for (const connection of this.connections)
      connection.close({ kind: 'policy', message: 'service closed' })
  }

  /** 断开已撤销主体的所有会话，并中止未完成的请求。 */
  disconnectPrincipal(id: string): void {
    for (const connection of this.connections) {
      if (connection.session.principal?.id === id) {
        connection.close({ kind: 'policy', message: 'authorization revoked' })
      }
    }
  }

  /** 按 id 查找已注册扩展；返回冻结后的契约与宿主处理器。 */
  findExtension(id: string): RegisteredExtension | undefined {
    return this.extensions.get(id)
  }
  /**
   * 注册一个扩展及宿主处理器；接受首条连接后禁止再注册。
   *
   * 处理器键必须与契约方法一一对应；注册内容冻结，后续修改不影响服务端。
   *
   * @param contract - 待校验和快照的扩展契约。
   * @param handlers - 与契约方法一一对应的宿主处理器。
   * @throws `Error`，当服务已关闭或已接受连接时。
   * @throws `RangeError`，当契约非法、重复注册、超出数量上限或处理器不匹配时。
   * @example
   * ```ts
   * server.registerExtension(contract, {
   *   'demo.echo': async (params, context) => params,
   * })
   * ```
   */
  registerExtension(
    contract: ExtensionContract,
    handlers: ExtensionHandlers,
  ): void {
    if (this.closed || this.registrationClosed)
      throw new Error('Cannot register after connections are accepted')
    this.extensions.register(contract, (snapshot) => {
      const bound = Object.freeze({ ...handlers })
      if (
        Object.keys(snapshot.methods).some(
          (name) => typeof bound[name] !== 'function',
        ) ||
        Object.keys(bound).some(
          (name) => !Object.hasOwn(snapshot.methods, name),
        )
      )
        throw new RangeError('Handlers must match extension methods')
      return { contract: snapshot, handlers: bound }
    })
  }

  /** 通知宿主，回调失败不改变连接状态。 */
  private notify<T extends unknown[]>(
    listener: ((...args: T) => void) | undefined,
    message: string,
    ...args: T
  ): void {
    try {
      listener?.(...args)
    } catch (error) {
      this.safeDiagnose(message, error)
    }
  }

  private notifyAuthenticatedConnectionCount(): void {
    this.notify(
      this.onAuthenticatedConnectionCountChanged,
      'authenticated connection notification failed',
      this.authenticatedConnectionCount,
    )
  }

  /** 诊断回调自身不能中断连接生命周期。 */
  private safeDiagnose(message: string, error?: unknown): void {
    try {
      this.diagnostics?.(message, error)
    } catch {
      return
    }
  }

  private tryReserveHandler(
    method: string,
    core: boolean,
  ): (() => void) | undefined {
    if (core) {
      if (this.activeCoreRequests >= this.limits.maxGlobalInFlightRequests)
        return
      this.activeCoreRequests++
      return releaseOnce(() => {
        this.activeCoreRequests--
      })
    }
    const count = this.activeHandlersByMethod.get(method) ?? 0
    if (
      this.activeHandlers >= this.limits.maxGlobalInFlightRequests ||
      count >= this.limits.maxMethodInFlightRequests
    )
      return
    this.activeHandlers++
    this.activeHandlersByMethod.set(method, count + 1)
    return releaseOnce(() => {
      this.activeHandlers--
      const remaining = (this.activeHandlersByMethod.get(method) ?? 1) - 1
      if (remaining === 0) this.activeHandlersByMethod.delete(method)
      else this.activeHandlersByMethod.set(method, remaining)
    })
  }
}

function releaseOnce(release: () => void): () => void {
  let activeHandlers = true
  return () => {
    if (!activeHandlers) return
    activeHandlers = false
    release()
  }
}
