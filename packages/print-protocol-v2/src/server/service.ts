import type { ExtensionContract } from '../protocol/contract.js'
import type { ServiceLimits } from '../protocol/limits.js'
import type { Timers } from '../runtime/timers.js'
import type { TextTransport } from '../transport/types.js'
import type {
  Authenticate,
  ExtensionHandlers,
  RegisteredExtension,
} from './types.js'

import { validateExtension } from '../protocol/contract.js'
import { integer } from '../protocol/decode.js'
import { DEFAULT_SERVICE_LIMITS } from '../protocol/limits.js'
import { defaultTimers } from '../runtime/timers.js'
import { ServerConnection } from './connection.js'

/** 通信服务选项。未配置认证钩子时只允许明确启用免认证。 */
export interface ProtocolServerOptions {
  allowUnauthenticated?: boolean
  authenticate?: Authenticate
  diagnostics?: (message: string, error?: unknown) => void
  heartbeat?: { intervalMs: number; timeoutMs: number }
  limits?: Partial<ServiceLimits>
  timers?: Timers
}

/** 传输无关的通信服务，不保存业务数据。 */
export class ProtocolServer {
  readonly limits: Readonly<ServiceLimits>
  readonly timers: Timers
  get connectionCount(): number {
    return this.connections.size
  }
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

  /** 尝试占用全局处理器槽；忽略取消的宿主处理器仍占用槽位。 */
  acquire(method: string, core: boolean): 'acquired' | 'core' | 'full' {
    if (core) {
      if (this.activeCore >= this.limits.maxGlobalInFlightRequests)
        return 'full'
      this.activeCore++
      return 'core'
    }
    if (!this.extensions.get(method.split('.')[0])?.contract.methods[method])
      return 'core'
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
  /** 关闭全部连接。 */
  close(): void {
    this.closed = true
    for (const c of this.connections)
      c.close({ kind: 'policy', message: 'service closed' })
  }
  /** 查找已注册扩展。 */
  extension(id: string): RegisteredExtension | undefined {
    return this.extensions.get(id)
  }
  /** 接入一条已由适配器验证来源的连接。 */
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
  /** 注册一个扩展及宿主处理器；启动接入后禁止改变契约。 */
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
  /** 释放处理器槽。 */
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
  /** 注销已终止连接。 */
  removeConnection(connection: ServerConnection): void {
    this.connections.delete(connection)
  }
}
