import type { ExtensionContract } from '../protocol/contract.ts'
import type { Timers } from '../runtime/timers.ts'
import type { OpenTransport, TextTransport } from '../transport/types.ts'

import { validateExtension } from '../protocol/contract.ts'
import { integer, isRecord } from '../protocol/decode.ts'
import { classifyMessage } from '../protocol/envelope.ts'
import { ProtocolError } from '../protocol/errors.ts'
import { decodeWireLimits } from '../protocol/limits.ts'
import { PROTOCOL_VERSION } from '../protocol/version.ts'
import {
  BackoffSequence,
  Cancellable,
  defaultTimers,
} from '../runtime/timers.ts'
import { exceedsByteLimit } from '../transport/utf8.ts'
import { DesktopClientError } from './errors.ts'
import { SendWindow } from './window.ts'

/**
 * 客户端装配选项；扩展和凭据均由调用方提供。
 *
 * 所有数值选项在构造时校验，非法值立即抛出 `RangeError`。
 *
 * @example
 * ```ts
 * const client = new ProtocolClient({
 *   open: createWebSocketOpen('wss://host.example/print'),
 *   extensions: [contract],
 *   credentials: () => host.getCredentials(),
 *   autoReconnect: true,
 * })
 * ```
 */
export interface ClientOptions {
  /** 断线后自动重连；重连只恢复会话，不会重发业务请求。 */
  autoReconnect?: boolean
  /** 建连与握手的总超时毫秒数。 */
  connectTimeoutMs?: number
  /**
   * 凭据提供函数；握手成功后自动调用并完成认证。
   * 可同步返回值或返回 Promise，返回值作为认证凭据发送。
   */
  credentials?: () => Promise<unknown> | unknown
  /** 诊断输出回调；用于事件校验失败、监听器异常与重连失败等本地问题。 */
  diagnostics?: (message: string, error?: unknown) => void
  /** 本端注册的扩展契约；服务端必须注册相同契约才能协商成功。 */
  extensions?: readonly ExtensionContract[]
  /** 本地接受的单条消息字节数上限；实际生效值取本地与对端公布的较小值。 */
  maxMessageBytes?: number
  /** 自动重连的退避延迟上限毫秒数。 */
  maxReconnectDelayMs?: number
  /** 传输打开器；每次建连调用一次，须响应中止信号。 */
  open: OpenTransport
  /** 发送窗口的本地排队容量；满载或超时时请求本地失败。 */
  queueCapacity?: number
  /** 请求在本地队列中等待的最长毫秒数。 */
  queueTimeoutMs?: number
  /** 自动重连的初始延迟毫秒数；按失败次数指数退避。 */
  reconnectDelayMs?: number
  /** 请求的默认超时毫秒数；可被 `request` 的 `timeoutMs` 覆盖。 */
  requestTimeoutMs?: number
  /** 计时实现；测试可注入虚拟时间。 */
  timers?: Timers
}

type State = 'closed' | 'connecting' | 'idle' | 'ready' | 'reconnecting'
type Pending = {
  cleanup(): void
  reject(error: unknown): void
  resolve(value: unknown): void
  timer: Cancellable
}

/**
 * 通用通信客户端；负责建连、握手协商、认证、请求分派与有界的本地排队。
 *
 * `connect()` 完成握手（及可选认证）后进入就绪状态；断开后未决请求
 * 全部失败，自动重连只恢复会话，不会重发业务请求。仅管理通信状态，
 * 不承载业务数据。
 */
export class ProtocolClient {
  /** 当前连接协商成功的扩展版本映射；键为扩展 id，值为协商版本。 */
  get capabilities(): Readonly<Record<string, number>> {
    return Object.fromEntries(this.negotiated)
  }
  /** 当前连接状态：`idle`、`connecting`、`ready`、`reconnecting` 或 `closed`。 */
  get currentState(): State {
    return this.state
  }
  /** 当前连接协商成功的方法与事件名列表。 */
  get supported(): Readonly<{
    events: readonly string[]
    methods: readonly string[]
  }> {
    return { events: [...this.events], methods: [...this.methods] }
  }
  private readonly backoff: BackoffSequence
  private connectPromise?: Promise<void>
  private readonly contracts = new Map<string, ExtensionContract>()
  private readonly events = new Set<string>()
  private generation = 0
  private readonly listeners = new Map<string, Set<(params: unknown) => void>>()
  private readonly localLimit: number
  private manualClose = false
  private messageLimit: number
  private readonly methods = new Set<string>()
  private readonly negotiated = new Map<string, number>()
  private opening?: AbortController
  private readonly pending = new Map<string, Pending>()
  private reconnectTimer?: Cancellable
  private seq = 0
  private state: State = 'idle'
  private readonly timers: Timers
  private transport?: TextTransport

  private unsubscribe?: () => void
  private watchdog?: Cancellable
  private watchdogMs = 30000
  private readonly window: SendWindow
  constructor(private readonly options: ClientOptions) {
    integer(options.connectTimeoutMs ?? 10000, 1, 2147483647)
    integer(options.requestTimeoutMs ?? 15000, 1, 2147483647)
    integer(options.queueCapacity ?? 128, 1, 65536)
    integer(options.queueTimeoutMs ?? 5000, 1, 2147483647)
    integer(options.maxMessageBytes ?? 5 * 1024 * 1024, 1, 2147483647)
    integer(options.reconnectDelayMs ?? 1000, 1, 2147483647)
    integer(
      options.maxReconnectDelayMs ?? 30000,
      options.reconnectDelayMs ?? 1000,
      2147483647,
    )
    this.backoff = new BackoffSequence(
      options.reconnectDelayMs ?? 1000,
      options.maxReconnectDelayMs ?? 30000,
    )
    this.timers = options.timers ?? defaultTimers
    this.localLimit = options.maxMessageBytes ?? 5 * 1024 * 1024
    this.messageLimit = this.localLimit
    if ((options.extensions?.length ?? 0) > 64)
      throw new RangeError('Too many extensions')
    for (const contract of options.extensions ?? []) {
      validateExtension(contract)
      if (this.contracts.has(contract.id))
        throw new RangeError('Duplicate extension')
      this.contracts.set(contract.id, contract)
    }
    const capabilities = [...this.contracts.values()].reduce(
      (count, ext) =>
        count +
        Object.keys(ext.methods).length +
        Object.keys(ext.events).length,
      0,
    )
    if (capabilities > 256) throw new RangeError('Too many capabilities')
    this.window = new SendWindow({
      capacity: options.queueCapacity ?? 128,
      max: 1,
      timeoutMs: options.queueTimeoutMs ?? 5000,
      timers: this.timers,
    })
  }

  /**
   * 在已建立的会话中使用给定凭据认证。
   *
   * @param credentials - 发送给服务端认证钩子的凭据原值。
   * @returns 认证结果，含已认证主体。
   * @throws {@link DesktopClientError}（`NOT_CONNECTED`），当客户端未就绪时。
   * @throws {@link ProtocolError}，当服务端返回失败（如 `AUTHENTICATION_FAILED`、`ALREADY_AUTHENTICATED`）时。
   */
  async authenticate(credentials: unknown): Promise<unknown> {
    if (this.state !== 'ready')
      throw new DesktopClientError('NOT_CONNECTED', 'Client is not ready')
    return this.sendRequest('session.authenticate', { credentials })
  }

  /** 关闭连接并使全部未决请求失败；此后不再自动重连，也不会重发请求。 */
  close(): void {
    this.manualClose = true
    this.backoff.reset()
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    this.generation++
    this.opening?.abort()
    const transport = this.transport
    this.handleClose(this.generation)
    transport?.close()
  }

  /**
   * 建连、握手并按需认证；完成后客户端进入就绪状态。
   *
   * 已就绪时直接兑现；进行中时返回同一 Promise；断线后可再次调用
   * （自动重连内部也会调用）。
   *
   * @returns 会话就绪时兑现。
   * @throws {@link ProtocolError}（`PROTOCOL_MISMATCH` 等），当协商结果与本地契约不一致时。
   * @throws {@link DesktopClientError}（`CLOSED`），当连接在建连过程中被关闭时。
   * @example
   * ```ts
   * await client.connect()
   * const result = await client.request('demo.echo', { value: 1 })
   * ```
   */
  connect(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve()
    if (this.connectPromise) return this.connectPromise
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    this.manualClose = false
    const generation = ++this.generation
    if (this.state !== 'reconnecting') this.state = 'connecting'
    const controller = new AbortController()
    this.opening = controller
    const timeout = new Cancellable(
      this.timers,
      this.options.connectTimeoutMs ?? 10000,
      () => controller.abort(),
    )
    const abortOpening = () => {
      const active = this.transport
      if (generation === this.generation) {
        this.handleClose(generation)
        active?.close()
      }
    }
    controller.signal.addEventListener('abort', abortOpening, { once: true })
    const operation = (async () => {
      const transport = await this.awaitOpen(controller)
      if (controller.signal.aborted || generation !== this.generation) {
        transport.close()
        throw new DesktopClientError('CLOSED', 'Connection closed')
      }
      this.transport = transport
      this.unsubscribe = transport.subscribe({
        close: () => this.handleClose(generation),
        message: (text) => this.receive(text, generation),
      })
      const result = await this.sendRequest('handshake', {
        capabilities: {
          events: [...this.contracts.values()].flatMap((ext) =>
            Object.keys(ext.events),
          ),
          methods: [...this.contracts.values()].flatMap((ext) =>
            Object.keys(ext.methods),
          ),
        },
        extensions: Object.fromEntries(
          [...this.contracts].map(([id, ext]) => [id, ext.version]),
        ),
        protocol: [PROTOCOL_VERSION],
      })
      if (transport !== this.transport || generation !== this.generation)
        throw new DesktopClientError('CLOSED', 'Connection closed')
      if (
        !isRecord(result) ||
        result.protocol !== PROTOCOL_VERSION ||
        !isRecord(result.extensions) ||
        !isRecord(result.capabilities) ||
        !Array.isArray(result.capabilities.methods) ||
        !Array.isArray(result.capabilities.events)
      )
        throw new ProtocolError('PROTOCOL_MISMATCH')
      if (!isRecord(result.heartbeat))
        throw new ProtocolError('INVALID_REQUEST')
      const intervalMs = integer(result.heartbeat.intervalMs, 1, 1073741823)
      const timeoutMs = integer(result.heartbeat.timeoutMs, 1, 1073741823)
      this.watchdogMs = Math.min(2147483647, intervalMs + timeoutMs + 5000)
      this.scheduleWatchdog(generation)
      const limits = decodeWireLimits(result.limits)
      this.messageLimit = Math.min(this.localLimit, limits.maxMessageBytes)
      this.window.setMax(limits.maxInFlightRequests)
      this.negotiated.clear()
      this.methods.clear()
      this.events.clear()
      for (const name of result.capabilities.methods)
        if (
          typeof name === 'string' &&
          this.contracts.get(name.split('.')[0])?.methods[name]
        )
          this.methods.add(name)
      for (const name of result.capabilities.events)
        if (
          typeof name === 'string' &&
          this.contracts.get(name.split('.')[0])?.events[name]
        )
          this.events.add(name)
      for (const [id, version] of Object.entries(result.extensions))
        if (this.contracts.get(id)?.version === version)
          this.negotiated.set(id, version as number)
      if (this.options.credentials)
        await this.sendRequest('session.authenticate', {
          credentials: await this.awaitAbortable(
            Promise.resolve().then(() => this.options.credentials?.()),
            controller.signal,
          ),
        })
      if (
        generation !== this.generation ||
        controller.signal.aborted ||
        !this.transport
      )
        throw new DesktopClientError('CLOSED', 'Connection closed')
      this.backoff.reset()
      this.state = 'ready'
    })()
      .catch((error) => {
        if (generation === this.generation) {
          const active = this.transport
          this.handleClose(generation)
          active?.close()
        }
        throw error
      })
      .finally(() => {
        timeout.cancel()
        controller.signal.removeEventListener('abort', abortOpening)
        if (this.opening === controller) this.opening = undefined
        if (this.connectPromise === operation) this.connectPromise = undefined
        if (this.state === 'closed' && !this.manualClose)
          this.scheduleReconnect()
      })
    this.connectPromise = operation
    return operation
  }

  /**
   * 订阅已注册扩展的事件；收到事件时按契约校验负载后交付。
   *
   * 同一事件可注册多个监听器；单个监听器异常被隔离并通过
   * `diagnostics` 上报，不影响其他监听器与连接。
   *
   * @param event - 带名称空间前缀的事件名，须属于已注册且已协商的扩展。
   * @param listener - 事件负载监听器；参数为契约校验后的数据。
   * @returns 取消订阅函数。
   * @throws {@link ProtocolError}（`METHOD_NOT_FOUND`），当事件未在本地契约中注册时。
   * @example
   * ```ts
   * const off = client.onEvent('demo.changed', (params) => {
   *   console.log('changed', params)
   * })
   * off() // 取消订阅
   * ```
   */
  onEvent(event: string, listener: (params: unknown) => void): () => void {
    const ext = this.contracts.get(event.split('.')[0])
    if (!ext?.events[event]) throw new ProtocolError('METHOD_NOT_FOUND')
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(listener)
    return () => {
      set?.delete(listener)
      if (!set?.size) this.listeners.delete(event)
    }
  }

  /**
   * 请求已协商扩展中的方法；参数与结果按契约校验。
   *
   * 发送前经本地发送窗口排队（满载或排队超时立即本地失败）；
   * 超时或取消时向对端发送取消控制帧，对端可能仍在处理，结果未知。
   *
   * @param method - 带名称空间前缀的方法名，须属于已注册且已协商的扩展。
   * @param params - 参数原值；先经契约 `params` 校验再上线。
   * @param options - 可选的 `timeoutMs` 与 `signal`；省略时使用客户端默认值。
   * @returns 契约校验后的结果。
   * @throws {@link DesktopClientError}（`NOT_CONNECTED` / `REQUEST_TIMEOUT` / `CLIENT_OVERLOADED` 等），当本地拒绝请求时。
   * @throws {@link ProtocolError}（`METHOD_NOT_FOUND` / `INVALID_PARAMS`），当方法不可用或参数未通过契约校验时。
   * @throws {@link ProtocolError}，当对端返回失败响应时，`code` 为线上错误码。
   * @example
   * ```ts
   * const controller = new AbortController()
   * const result = await client.request('demo.echo', { value: 1 }, {
   *   timeoutMs: 3000,
   *   signal: controller.signal,
   * })
   * ```
   */
  async request<T = unknown>(
    method: string,
    params: unknown,
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<T> {
    if (options.timeoutMs !== undefined)
      integer(options.timeoutMs, 1, 2147483647)
    if (this.state !== 'ready')
      throw new DesktopClientError('NOT_CONNECTED', 'Client is not ready')
    const id = method.split('.')[0]
    const ext = this.contracts.get(id)
    const definition = ext?.methods[method]
    if (
      !definition ||
      !this.methods.has(method) ||
      this.negotiated.get(id) !== ext?.version
    )
      throw new ProtocolError('METHOD_NOT_FOUND')
    if (options.signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    let input: unknown
    try {
      input = definition.params(params)
    } catch {
      throw new ProtocolError('INVALID_PARAMS')
    }
    const value = await this.sendRequest(method, input, options)
    try {
      return definition.result(value) as T
    } catch {
      throw new ProtocolError('INVALID_REQUEST', 'Invalid response payload')
    }
  }

  private async awaitAbortable<T>(
    operation: Promise<T>,
    signal: AbortSignal,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const abort = () =>
        reject(new DesktopClientError('CLOSED', 'Connection opening aborted'))
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) {
        abort()
        return
      }
      operation.then(
        (value) => {
          signal.removeEventListener('abort', abort)
          resolve(value)
        },
        (error) => {
          signal.removeEventListener('abort', abort)
          reject(error)
        },
      )
    })
  }
  private async awaitOpen(controller: AbortController): Promise<TextTransport> {
    const opening = this.options.open(controller.signal)
    return new Promise((resolve, reject) => {
      const abort = () =>
        reject(new DesktopClientError('CLOSED', 'Connection opening aborted'))
      controller.signal.addEventListener('abort', abort, { once: true })
      if (controller.signal.aborted) {
        abort()
        return
      }
      opening.then(
        (transport) => {
          controller.signal.removeEventListener('abort', abort)
          if (controller.signal.aborted) transport.close()
          else resolve(transport)
        },
        (error) => {
          controller.signal.removeEventListener('abort', abort)
          reject(error)
        },
      )
    })
  }
  private diagnose(message: string, error: unknown): void {
    try {
      this.options.diagnostics?.(message, error)
    } catch {
      // 诊断失败不影响后续监听器或重连。
    }
  }
  private handleClose(generation: number): void {
    if (generation !== this.generation) return
    this.state = 'closed'
    this.watchdog?.cancel()
    this.watchdog = undefined
    this.negotiated.clear()
    this.methods.clear()
    this.events.clear()
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.transport = undefined
    this.window.dispose()
    this.window.reset()
    this.messageLimit = this.localLimit
    for (const p of this.pending.values()) {
      p.timer.cancel()
      p.cleanup()
      p.reject(new DesktopClientError('CLOSED', 'Connection closed'))
    }
    this.pending.clear()
    if (!this.connectPromise && !this.manualClose) this.scheduleReconnect()
  }
  private receive(text: string, generation: number): void {
    if (generation !== this.generation || !this.transport) return
    if (this.state === 'ready') this.scheduleWatchdog(generation)
    if (exceedsByteLimit(text, this.messageLimit)) {
      this.close()
      return
    }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      this.close()
      return
    }
    const msg = classifyMessage(value)
    if (msg.kind === 'control' && msg.frame.ctl === 'ping') {
      try {
        this.transport?.send(JSON.stringify({ ctl: 'pong', t: msg.frame.t }))
      } catch {
        this.close()
      }
      return
    }
    if (msg.kind === 'response') {
      const call = this.pending.get(msg.frame.id)
      if (!call) return
      this.pending.delete(msg.frame.id)
      call.timer.cancel()
      call.cleanup()
      if (msg.frame.ok) call.resolve(msg.frame.result)
      else
        call.reject(
          new ProtocolError(
            msg.frame.error.code,
            msg.frame.error.message,
            msg.frame.error.retryAfterMs,
            msg.frame.error.retryable,
          ),
        )
    } else if (msg.kind === 'event') {
      const id = msg.frame.event.split('.')[0]
      const ext = this.contracts.get(id)
      const def = ext?.events[msg.frame.event]
      if (
        !def ||
        !this.events.has(msg.frame.event) ||
        this.negotiated.get(id) !== ext?.version
      )
        return
      let data: unknown
      try {
        data = def.params(msg.frame.params)
      } catch (error) {
        this.diagnose('invalid event', error)
        return
      }
      for (const fn of this.listeners.get(msg.frame.event) ?? []) {
        try {
          fn(data)
        } catch (error) {
          this.diagnose('event listener failed', error)
        }
      }
    }
  }
  private scheduleReconnect(): void {
    if (!this.options.autoReconnect || this.manualClose || this.reconnectTimer)
      return
    this.state = 'reconnecting'
    const delay = this.backoff.next()
    this.reconnectTimer = new Cancellable(this.timers, delay, () => {
      this.reconnectTimer = undefined
      void this.connect().catch((error) =>
        this.diagnose('reconnect failed', error),
      )
    })
  }
  private scheduleWatchdog(generation: number): void {
    this.watchdog?.cancel()
    this.watchdog = new Cancellable(this.timers, this.watchdogMs, () => {
      if (generation !== this.generation) return
      const transport = this.transport
      this.handleClose(generation)
      transport?.close({ kind: 'policy', message: 'heartbeat timeout' })
    })
  }
  private async sendRequest(
    method: string,
    params: unknown,
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<unknown> {
    const generation = this.generation
    const transport = this.transport
    if (options.signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    if (!transport)
      throw new DesktopClientError(
        'CLOSED',
        'Connection closed or request cancelled',
      )
    const id = `c-${++this.seq}`
    const text = JSON.stringify({ id, method, params })
    if (exceedsByteLimit(text, this.messageLimit))
      throw new DesktopClientError(
        'MESSAGE_TOO_LARGE',
        'Request exceeds message limit',
      )
    await this.window.acquire(options.signal)
    if (
      generation !== this.generation ||
      transport !== this.transport ||
      options.signal?.aborted
    ) {
      this.window.release()
      if (options.signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
      throw new DesktopClientError('CLOSED', 'Connection closed')
    }
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        options.signal?.removeEventListener('abort', cancel)
        this.window.release()
      }
      const cancel = () => {
        if (!this.pending.delete(id)) return
        call.timer.cancel()
        try {
          transport.send(JSON.stringify({ ctl: 'cancel-req', id }))
        } catch {
          // 对端可能已关闭。
        }
        cleanup()
        reject(new ProtocolError('REQUEST_CANCELLED'))
      }
      const call: Pending = {
        cleanup,
        reject,
        resolve,
        timer: new Cancellable(
          this.timers,
          options.timeoutMs ?? this.options.requestTimeoutMs ?? 15000,
          () => {
            this.pending.delete(id)
            try {
              transport.send(JSON.stringify({ ctl: 'cancel-req', id }))
            } catch {
              // 对端可能已关闭。
            }
            cleanup()
            reject(
              new DesktopClientError('REQUEST_TIMEOUT', 'Request timed out'),
            )
          },
        ),
      }
      this.pending.set(id, call)
      options.signal?.addEventListener('abort', cancel, { once: true })
      try {
        transport.send(text)
      } catch (error) {
        if (!this.pending.delete(id)) return
        call.timer.cancel()
        cleanup()
        reject(error)
      }
    })
  }
}
