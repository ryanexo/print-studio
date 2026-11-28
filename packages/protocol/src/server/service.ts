import type { ExtensionContract } from '../protocol/contract.ts'
import type { ServiceLimits } from '../protocol/limits.ts'
import type { Timers } from '../runtime/timers.ts'
import type { TextTransport } from '../transport/types.ts'
import type {
  Authenticate,
  ExtensionHandlers,
  RegisteredExtension,
} from './types.ts'

import { validateExtension } from '../protocol/contract.ts'
import { integer } from '../protocol/decode.ts'
import { DEFAULT_SERVICE_LIMITS } from '../protocol/limits.ts'
import { defaultTimers } from '../runtime/timers.ts'
import { ServerConnection } from './connection.ts'

/**
 * 通信服务选项。
 *
 * 未配置 `authenticate` 时必须显式设置 `allowUnauthenticated`，
 * 服务默认拒绝匿名会话。
 */
export interface ProtocolServerOptions {
  /** 允许未认证会话；仅在无认证钩子的嵌入式场景显式启用。 */
  allowUnauthenticated?: boolean
  /** 宿主认证钩子；提供后 `authenticated` 级别的方法要求会话已完成认证。 */
  authenticate?: Authenticate
  /** 诊断输出回调；用于处理器失败等内部故障。 */
  diagnostics?: (message: string, error?: unknown) => void
  /** 心跳探测配置；`intervalMs` 为探测间隔，`timeoutMs` 为无帧判定超时。 */
  heartbeat?: { intervalMs: number; timeoutMs: number }
  /** 通信预算；按字段覆盖 {@link DEFAULT_SERVICE_LIMITS}。 */
  limits?: Partial<ServiceLimits>
  /** 计时实现；测试可注入虚拟时间。 */
  timers?: Timers
}

/**
 * 传输无关的通信服务；注册扩展与宿主处理器，管理连接与有界通信预算。
 *
 * 装配流程：构造服务 → 注册扩展与处理器 → 经适配器或 `handleConnection`
 * 接入连接。接受首条连接后契约冻结；服务不保存业务数据。
 *
 * @example
 * ```ts
 * const server = new ProtocolServer({ authenticate })
 * server.registerExtension(contract, handlers)
 * createConnectionServer(server, {
 *   port: 8722,
 *   allowedOrigins: ['https://app.example.com'],
 * })
 * ```
 */
export class ProtocolServer {
  /** 生效的通信预算；构造时校验并冻结。 */
  readonly limits: Readonly<ServiceLimits>
  /** 生效的计时实现。 */
  readonly timers: Timers
  /** 统计已认证会话。 */
  get authenticatedConnections(): number {
    return [...this.connections].filter(
      (connection) => connection.session.principal,
    ).length
  }
  /** 当前接入的连接数。 */
  get connectionCount(): number {
    return this.connections.size
  }
  /** 握手向对端公布的预算快照。 */
  get limitsSnapshot() {
    return {
      maxInFlightRequests: this.limits.maxInFlightRequests,
      maxMessageBytes: this.limits.maxMessageBytes,
    }
  }
  private active = 0
  private activeCore = 0
  private closed = false
  private readonly connections = new Set<ServerConnection>()
  private readonly extensions = new Map<string, RegisteredExtension>()

  private readonly methodCounts = new Map<string, number>()

  private sealed = false
  private seq = 0

  constructor(readonly options: ProtocolServerOptions) {
    if (!options.authenticate && !options.allowUnauthenticated)
      throw new RangeError(
        'Authentication is required unless allowUnauthenticated is enabled',
      )
    const v = { ...DEFAULT_SERVICE_LIMITS, ...options.limits }
    this.limits = Object.freeze({
      maxConnections: integer(v.maxConnections, 1, 65536),
      maxGlobalInFlightRequests: integer(
        v.maxGlobalInFlightRequests,
        1,
        1000000,
      ),
      maxInFlightRequests: integer(v.maxInFlightRequests, 1, 65536),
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
    integer(heartbeat.intervalMs, 1, 1073741823)
    integer(heartbeat.timeoutMs, 1, 1073741823)
  }

  /**
   * 尝试占用处理器槽位；由连接运行时在分派前调用。
   * 忽略取消信号的宿主处理器仍占用槽位至其结束。
   *
   * @param method - 线上方法名。
   * @param core - 是否按核心方法占用（握手、认证）。
   * @returns `'acquired'`（已占用扩展方法槽位）、`'core'`（按核心方法占用）、`'unregistered'`（无处理器）或 `'full'`（预算已满）。
   */
  acquire(
    method: string,
    core: boolean,
  ): 'acquired' | 'core' | 'full' | 'unregistered' {
    if (core) {
      if (this.activeCore >= this.limits.maxGlobalInFlightRequests)
        return 'full'
      this.activeCore++
      return 'core'
    }
    const extension = this.extensions.get(method.split('.')[0])
    if (!extension || !Object.hasOwn(extension.contract.methods, method))
      return 'unregistered'
    const count = this.methodCounts.get(method) ?? 0
    if (
      this.active >= this.limits.maxGlobalInFlightRequests ||
      count >= this.limits.maxMethodInFlightRequests
    )
      return 'full'
    this.active++
    this.methodCounts.set(method, count + 1)
    return 'acquired'
  }
  /** 关闭全部连接并停止接入；已连接对端收到策略关闭原因。 */
  close(): void {
    this.closed = true
    for (const c of this.connections)
      c.close({ kind: 'policy', message: 'service closed' })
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
  extension(id: string): RegisteredExtension | undefined {
    return this.extensions.get(id)
  }
  /**
   * 接入一条已由适配器完成来源校验的连接。
   *
   * 服务已关闭或达到连接数上限时拒绝接入并关闭传输。
   *
   * @param transport - 已建立的文本传输。
   * @param meta - 会话元信息；`origin` 来自适配器的来源校验。
   * @returns 新建的连接运行时；拒绝接入时返回 `undefined`。
   */
  handleConnection(
    transport: TextTransport,
    meta: { origin?: string } = {},
  ): ServerConnection | undefined {
    if (this.closed || this.connections.size >= this.limits.maxConnections) {
      transport.close({ kind: 'policy', message: 'connection limit reached' })
      return undefined
    }
    this.sealed = true
    const conn = new ServerConnection(this, transport, {
      id: `session-${++this.seq}`,
      origin: meta.origin,
    })
    this.connections.add(conn)
    return conn
  }
  /**
   * 注册一个扩展及宿主处理器；接受首条连接后禁止再注册。
   *
   * 处理器键必须与契约方法一一对应；注册内容冻结，后续修改不影响服务端。
   *
   * @param contract - 扩展契约；须先通过 {@link validateExtension} 校验。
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
    if (this.closed || this.sealed)
      throw new Error('Cannot register after connections are accepted')
    validateExtension(contract)
    if (this.extensions.size >= 64) throw new RangeError('Too many extensions')
    if (this.extensions.has(contract.id))
      throw new RangeError('Duplicate extension')
    const declared =
      Object.keys(contract.methods).length + Object.keys(contract.events).length
    const registered = [...this.extensions.values()].reduce(
      (total, ext) =>
        total +
        Object.keys(ext.contract.methods).length +
        Object.keys(ext.contract.events).length,
      0,
    )
    if (registered + declared > 256)
      throw new RangeError('Too many capabilities')
    const expected = Object.keys(contract.methods)
    if (
      expected.some((name) => typeof handlers[name] !== 'function') ||
      Object.keys(handlers).some(
        (name) => !Object.hasOwn(contract.methods, name),
      )
    )
      throw new RangeError('Handlers must match extension methods')
    const methods = Object.fromEntries(
      Object.entries(contract.methods).map(([name, definition]) => [
        name,
        Object.freeze({ ...definition }),
      ]),
    )
    const events = Object.fromEntries(
      Object.entries(contract.events).map(([name, definition]) => [
        name,
        Object.freeze({ ...definition }),
      ]),
    )
    this.extensions.set(contract.id, {
      contract: Object.freeze({
        ...contract,
        events: Object.freeze(events),
        methods: Object.freeze(methods),
      }),
      handlers: Object.freeze({ ...handlers }),
    })
  }
  /** 释放 {@link acquire} 占用的处理器槽位；由连接运行时在请求结束时调用。 */
  release(method: string, core = false): void {
    if (core) {
      this.activeCore--
      return
    }
    this.active--
    const count = this.methodCounts.get(method) ?? 0
    if (count <= 1) this.methodCounts.delete(method)
    else this.methodCounts.set(method, count - 1)
  }
  /** 注销已终止的连接；由连接运行时在清理时调用。 */
  removeConnection(connection: ServerConnection): void {
    this.connections.delete(connection)
  }
}
