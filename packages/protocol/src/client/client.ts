import type { ExtensionContract } from '../protocol/contract'
import type { NegotiatedExtensions } from '../protocol/session'
import type { Timers } from '../runtime/timers'
import type {
  TextTransport,
  TransportCloseReason,
  TransportOpener,
} from '../transport/types'

import { integer } from '../protocol/decode'
import { classifyFrame } from '../protocol/envelope'
import { ProtocolError } from '../protocol/errors'
import { ExtensionRegistry } from '../protocol/extensions'
import { DEFAULT_SEND_BUFFER_BYTES } from '../protocol/limits'
import {
  createHandshakeOffer,
  decodeAuthenticationResult,
  decodeHandshakeResult,
  negotiateExtensions,
} from '../protocol/session'
import { SendBufferError, sendWithBudget } from '../runtime/send-budget'
import {
  BackoffSequence,
  CancelableTimer,
  defaultTimers,
} from '../runtime/timers'
import { subscribeToTransport } from '../transport/subscription'
import { exceedsByteLimit } from '../transport/utf8'
import { awaitAbortable } from './abortable'
import { ClientError } from './errors'
import { RequestChannel } from './request-channel'

/**
 * 客户端装配选项；扩展和凭据均由调用方提供。
 *
 * 所有数值选项在构造时校验，非法值立即抛出 `RangeError`。
 *
 * @example
 * ```ts
 * const client = new Client({
 *   open: createWebSocketOpener('wss://host.example/print'),
 *   extensions: [contract],
 *   credentials: () => host.getCredentials(),
 *   autoReconnect: true,
 * })
 * ```
 */
export interface ClientOptions {
  /** 断线后自动重连；重连只恢复会话，不会重发业务请求。 */
  autoReconnect?: boolean
  /** 打开传输、握手及准备会话的总超时毫秒数。 */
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
  /** 本地每连接发送缓冲字节上限；超出时关闭连接。 */
  maxSendBufferBytes?: number
  /** 传输打开器；每次建连调用一次，须响应中止信号。 */
  open: TransportOpener
  /** 握手后、发布就绪前准备会话；断线会中止等待。 */
  prepareSession?: (session: SessionPreparation) => Promise<void> | void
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

/** 客户端的连接状态。 */
export type ClientState =
  'closed' | 'connecting' | 'idle' | 'ready' | 'reconnecting'

/** 握手后的会话信息及仅作用于本次建连的认证操作。 */
export interface SessionPreparation {
  /** 在准备阶段使用给定凭据认证；准备完成后请使用 `Client.authenticate`。 */
  authenticate(credentials: unknown): Promise<void>
  /** 已协商扩展的版本快照。 */
  extensionVersions: Readonly<Record<string, number>>
  /** 准备期间建连失败或关闭时中止。 */
  signal: AbortSignal
  /** 本次握手协商到的方法与事件快照。 */
  supportedMembers: Client['supportedMembers']
}

/**
 * 通用通信客户端；负责建连、握手协商、认证、请求分派与有界的本地排队。
 *
 * `connect()` 完成握手（及可选认证）后进入就绪状态；断开后未决请求
 * 全部失败，自动重连只恢复会话，不会重发业务请求。仅管理通信状态，
 * 不承载业务数据。
 */
export class Client {
  /** 当前连接协商成功的扩展版本映射；键为扩展 id，值为协商版本。 */
  get extensionVersions(): Readonly<Record<string, number>> {
    return Object.fromEntries(this.negotiated?.extensions ?? [])
  }
  /** 当前连接状态：`idle`、`connecting`、`ready`、`reconnecting` 或 `closed`。 */
  get state(): ClientState {
    return this.connectionState
  }
  /** 当前连接协商成功的方法与事件名列表。 */
  get supportedMembers(): Readonly<{
    events: readonly string[]
    methods: readonly string[]
  }> {
    return {
      events: [...(this.negotiated?.events.keys() ?? [])],
      methods: [...(this.negotiated?.methods.keys() ?? [])],
    }
  }
  private readonly backoff: BackoffSequence
  private connectController?: AbortController
  private connectionGeneration = 0
  private connectionState: ClientState = 'idle'
  private connectPromise?: Promise<void>
  private connectTimer?: CancelableTimer
  private readonly contracts = new ExtensionRegistry<{
    contract: Readonly<ExtensionContract>
  }>()
  private readonly eventListeners = new Map<
    string,
    Set<(params: unknown) => void>
  >()
  private heartbeatDeadlineMs = 30000
  private heartbeatWatchdog?: CancelableTimer
  private readonly localMessageLimit: number
  private manualClose = false
  private readonly maxSendBufferBytes: number
  private negotiated?: NegotiatedExtensions
  private negotiatedMessageLimit: number
  private readonly options: Readonly<ClientOptions>
  private reconnectTimer?: CancelableTimer
  // 延迟期间按需创建；多个调用只等待同一次尝试，不跨失败重放。
  private reconnectWait?: {
    cancel: () => void
    pending: Promise<void>
    start: (attempt: Promise<void>) => void
  }
  private requests?: RequestChannel
  private readonly stateListeners = new Set<(state: ClientState) => void>()
  private stateRevision = 0

  private readonly timers: Timers
  private transport?: TextTransport
  private unsubscribe?: () => void
  constructor(options: ClientOptions) {
    this.options = Object.freeze({ ...options })
    this.maxSendBufferBytes = integer(
      options.maxSendBufferBytes ?? DEFAULT_SEND_BUFFER_BYTES,
      1,
      2147483647,
    )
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
    this.localMessageLimit = options.maxMessageBytes ?? 5 * 1024 * 1024
    this.negotiatedMessageLimit = this.localMessageLimit
    for (const contract of options.extensions ?? [])
      this.contracts.register(contract, (snapshot) => ({ contract: snapshot }))
  }

  /**
   * 在已建立的会话中使用给定凭据认证。
   *
   * @param credentials - 发送给服务端认证钩子的凭据原值。
   * @returns 认证结果，含已认证主体。
   * @throws {@link ClientError}（`NOT_CONNECTED`），当客户端未就绪时。
   * @throws {@link ProtocolError}，当服务端返回失败（如 `AUTHENTICATION_FAILED`、`ALREADY_AUTHENTICATED`）时。
   */
  async authenticate(credentials: unknown) {
    if (this.connectionState !== 'ready')
      throw new ClientError('NOT_CONNECTED', 'Client is not ready')
    return this.authenticateSession(credentials)
  }

  /** 关闭连接并使全部未决请求失败；此后不再自动重连，也不会重发请求。 */
  close(): void {
    this.manualClose = true
    this.backoff.reset()
    this.reconnectWait?.cancel()
    this.reconnectWait = undefined
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    if (this.connectionState === 'closed') return
    this.disconnect(this.connectionGeneration)
  }

  /**
   * 建连、握手并按需认证；完成后客户端进入就绪状态。
   *
   * 已就绪时直接兑现；进行中时返回同一 Promise；断线后可再次调用
   * （自动重连内部也会调用）。
   *
   * @param options - `respectBackoff` 为 true 时加入已安排的下一次重连，而非提前尝试。
   * @returns 会话就绪时兑现。
   * @throws {@link ProtocolError}（`PROTOCOL_MISMATCH` 等），当协商结果与本地契约不一致时。
   * @throws {@link ClientError}（`CLOSED` / `REQUEST_TIMEOUT`），当建连被关闭或超过总时限时。
   * @example
   * ```ts
   * await client.connect()
   * const result = await client.request('demo.echo', { value: 1 })
   * ```
   */
  connect(options: { respectBackoff?: boolean } = {}): Promise<void> {
    if (this.connectionState === 'ready') return Promise.resolve()
    if (this.connectPromise) return this.connectPromise
    if (options.respectBackoff && this.reconnectTimer) {
      return this.waitForReconnect()
    }
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    this.manualClose = false
    const connectionGeneration = ++this.connectionGeneration
    const controller = new AbortController()
    this.connectController = controller
    let timedOut = false
    this.connectTimer = new CancelableTimer(
      this.timers,
      this.options.connectTimeoutMs ?? 10000,
      () => {
        timedOut = true
        this.disconnect(connectionGeneration)
      },
    )
    const operation = Promise.resolve()
      .then(() =>
        this.establishSession(connectionGeneration, controller.signal),
      )
      .catch((error) => {
        // 仅当前建立过程的明确终止错误可停止重连；迟到的失败不能关闭新一代。
        if (
          connectionGeneration === this.connectionGeneration &&
          error instanceof ProtocolError &&
          error.retryable === false
        ) {
          this.close()
        } else {
          this.disconnect(connectionGeneration)
        }
        if (timedOut)
          throw new ClientError('REQUEST_TIMEOUT', 'Connection timed out')
        throw error
      })
      .finally(() => {
        if (this.connectPromise !== operation) return
        this.connectTimer?.cancel()
        this.connectTimer = undefined
        this.connectController = undefined
        this.connectPromise = undefined
      })
    this.connectPromise = operation
    this.reconnectWait?.start(operation)
    this.reconnectWait = undefined
    if (this.connectionState !== 'reconnecting') this.setState('connecting')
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
    if (!ext?.contract.events[event])
      throw new ProtocolError('METHOD_NOT_FOUND')
    let set = this.eventListeners.get(event)
    if (!set) {
      set = new Set()
      this.eventListeners.set(event, set)
    }
    set.add(listener)
    return () => {
      set?.delete(listener)
      if (!set?.size) this.eventListeners.delete(event)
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
   * @throws {@link ClientError}（`NOT_CONNECTED` / `REQUEST_TIMEOUT` / `CLIENT_OVERLOADED` 等），当本地拒绝请求时。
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
    if (this.connectionState !== 'ready')
      throw new ClientError('NOT_CONNECTED', 'Client is not ready')
    const definition = this.negotiated?.methods.get(method)
    if (!definition) throw new ProtocolError('METHOD_NOT_FOUND')
    if (options.signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    const requests = this.requireRequestChannel()
    let input: unknown
    try {
      input = definition.params.encode(params)
    } catch (error) {
      throw error instanceof ProtocolError
        ? error
        : new ProtocolError('INVALID_PARAMS')
    }
    const value = await requests.send(
      method,
      input,
      this.negotiatedMessageLimit,
      options,
    )
    try {
      return definition.result.decode(value) as T
    } catch {
      throw new ProtocolError('INVALID_REQUEST', 'Invalid response payload')
    }
  }

  /**
   * 订阅后续连接状态变化。返回函数解除订阅，监听器异常经诊断回调报告。
   * @example
   * ```ts
   * const unsubscribe = client.subscribeState((state) => console.log(state))
   * await client.connect()
   * unsubscribe()
   * ```
   */
  subscribeState(listener: (state: ClientState) => void): () => void {
    this.stateListeners.add(listener)
    return () => this.stateListeners.delete(listener)
  }

  private assertCurrentConnection(connectionGeneration: number): void {
    if (connectionGeneration !== this.connectionGeneration)
      throw new ClientError('CLOSED', 'Connection closed')
  }

  private attachTransport(
    transport: TextTransport,
    connectionGeneration: number,
  ): RequestChannel {
    this.transport = transport
    const requests = new RequestChannel(
      (text) => this.sendText(connectionGeneration, text),
      {
        capacity: this.options.queueCapacity ?? 128,
        queueTimeoutMs: this.options.queueTimeoutMs ?? 5000,
        requestTimeoutMs: this.options.requestTimeoutMs ?? 15000,
        timers: this.timers,
      },
    )
    this.requests = requests
    const unsubscribe = subscribeToTransport(
      transport,
      {
        close: () => this.handleClose(connectionGeneration),
        message: (text) => this.receive(text, connectionGeneration),
      },
      () => connectionGeneration === this.connectionGeneration,
      (error) => this.diagnose('transport unsubscribe failed', error),
    )
    this.assertCurrentConnection(connectionGeneration)
    this.unsubscribe = unsubscribe
    return requests
  }

  private async authenticateSession(
    credentials: unknown,
    requests = this.requireRequestChannel(),
  ) {
    return decodeAuthenticationResult(
      await requests.send(
        'session.authenticate',
        { credentials },
        this.negotiatedMessageLimit,
      ),
    )
  }

  private closeTransport(
    transport: TextTransport,
    reason?: TransportCloseReason,
  ): void {
    try {
      transport.close(reason)
    } catch (error) {
      this.diagnose('transport close failed', error)
    }
  }

  private diagnose(message: string, error: unknown): void {
    try {
      this.options.diagnostics?.(message, error)
    } catch {
      // 诊断失败不影响后续监听器或重连。
    }
  }

  private disconnect(
    connectionGeneration: number,
    reason?: TransportCloseReason,
  ): void {
    if (connectionGeneration !== this.connectionGeneration) return
    const transport = this.transport
    this.handleClose(connectionGeneration)
    if (transport) this.closeTransport(transport, reason)
  }

  private async establishSession(
    connectionGeneration: number,
    signal: AbortSignal,
  ): Promise<void> {
    this.assertCurrentConnection(connectionGeneration)
    const transport = await awaitAbortable(
      signal,
      () => this.options.open(signal),
      (late) => this.closeTransport(late),
    )
    if (connectionGeneration !== this.connectionGeneration) {
      this.closeTransport(transport)
      throw new ClientError('CLOSED', 'Connection closed')
    }
    const requests = this.attachTransport(transport, connectionGeneration)
    await this.handshake(requests, connectionGeneration)
    const credentials = this.options.credentials
    if (credentials) {
      const value = await awaitAbortable(signal, credentials)
      await this.authenticateSession(value, requests)
    }
    const prepare = this.options.prepareSession
    if (prepare)
      await this.prepareSession(prepare, connectionGeneration, requests, signal)
    this.assertCurrentConnection(connectionGeneration)
    this.backoff.reset()
    this.setState('ready')
    this.assertCurrentConnection(connectionGeneration)
  }

  private handleClose(connectionGeneration: number): void {
    if (connectionGeneration !== this.connectionGeneration) return
    this.connectionGeneration++
    const previous = this.connectionState
    this.connectionState = 'closed'
    const connectController = this.connectController
    this.connectController = undefined
    this.connectPromise = undefined
    this.connectTimer?.cancel()
    this.connectTimer = undefined
    this.heartbeatWatchdog?.cancel()
    this.heartbeatWatchdog = undefined
    this.negotiated = undefined
    const unsubscribe = this.unsubscribe
    this.unsubscribe = undefined
    this.transport = undefined
    const requests = this.requests
    this.requests = undefined
    this.negotiatedMessageLimit = this.localMessageLimit
    unsubscribe?.()
    requests?.close()
    connectController?.abort()
    if (this.connectionGeneration !== connectionGeneration + 1) return
    this.setState(
      this.scheduleReconnect() ? 'reconnecting' : 'closed',
      previous,
    )
  }

  private async handshake(
    requests: RequestChannel,
    connectionGeneration: number,
  ): Promise<void> {
    const result = await requests.send(
      'handshake',
      createHandshakeOffer(this.contracts.contracts()),
      this.localMessageLimit,
    )
    this.assertCurrentConnection(connectionGeneration)
    const handshake = decodeHandshakeResult(result)
    const {
      heartbeat: { intervalMs, timeoutMs },
      limits,
    } = handshake
    this.heartbeatDeadlineMs = Math.min(
      2147483647,
      intervalMs + timeoutMs + 5000,
    )
    this.scheduleWatchdog(connectionGeneration)
    this.negotiatedMessageLimit = Math.min(
      this.localMessageLimit,
      limits.maxMessageBytes,
    )
    requests.configure(limits.maxInFlightRequests)
    this.negotiated = negotiateExtensions(
      handshake,
      (id) => this.contracts.get(id)?.contract,
    )
  }

  private async prepareSession(
    prepare: NonNullable<ClientOptions['prepareSession']>,
    connectionGeneration: number,
    requests: RequestChannel,
    signal: AbortSignal,
  ): Promise<void> {
    let preparing = true
    try {
      await awaitAbortable(signal, () =>
        prepare({
          authenticate: async (credentials) => {
            this.assertCurrentConnection(connectionGeneration)
            if (!preparing)
              throw new ClientError('CLOSED', 'Session preparation ended')
            await this.authenticateSession(credentials, requests)
          },
          extensionVersions: this.extensionVersions,
          signal,
          supportedMembers: this.supportedMembers,
        }),
      )
    } finally {
      preparing = false
    }
  }
  private receive(text: string, connectionGeneration: number): void {
    if (connectionGeneration !== this.connectionGeneration || !this.transport)
      return
    if (this.connectionState === 'ready')
      this.scheduleWatchdog(connectionGeneration)
    if (exceedsByteLimit(text, this.negotiatedMessageLimit)) {
      this.disconnect(connectionGeneration)
      return
    }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      this.disconnect(connectionGeneration)
      return
    }
    const msg = classifyFrame(value)
    if (msg.kind === 'control' && msg.frame.ctl === 'ping') {
      try {
        this.sendText(
          connectionGeneration,
          JSON.stringify({ ctl: 'pong', t: msg.frame.t }),
        )
      } catch {
        if (connectionGeneration === this.connectionGeneration)
          this.disconnect(connectionGeneration)
      }
      return
    }
    if (msg.kind === 'response') {
      this.requests?.receive(msg.frame)
    } else if (msg.kind === 'event') {
      const def = this.negotiated?.events.get(msg.frame.event)
      if (!def) return
      let data: unknown
      try {
        data = def.params.decode(msg.frame.params)
      } catch (error) {
        this.diagnose('invalid event', error)
        return
      }
      for (const fn of this.eventListeners.get(msg.frame.event) ?? []) {
        if (connectionGeneration !== this.connectionGeneration) return
        try {
          fn(data)
        } catch (error) {
          this.diagnose('event listener failed', error)
        }
      }
    }
  }
  private requireRequestChannel(): RequestChannel {
    if (!this.requests) throw new ClientError('CLOSED', 'Connection closed')
    return this.requests
  }
  private scheduleReconnect(): boolean {
    if (!this.options.autoReconnect || this.manualClose || this.reconnectTimer)
      return false
    const delay = this.backoff.next()
    this.reconnectTimer = new CancelableTimer(this.timers, delay, () => {
      this.reconnectTimer = undefined
      void this.connect().catch((error) =>
        this.diagnose('reconnect failed', error),
      )
    })
    return true
  }

  private scheduleWatchdog(connectionGeneration: number): void {
    this.heartbeatWatchdog?.cancel()
    this.heartbeatWatchdog = new CancelableTimer(
      this.timers,
      this.heartbeatDeadlineMs,
      () => {
        this.disconnect(connectionGeneration, {
          kind: 'policy',
          message: 'heartbeat timeout',
        })
      },
    )
  }

  private sendText(connectionGeneration: number, text: string): void {
    this.assertCurrentConnection(connectionGeneration)
    const transport = this.transport
    if (!transport) throw new ClientError('CLOSED', 'Connection closed')
    try {
      sendWithBudget(transport, text, this.maxSendBufferBytes)
    } catch (error) {
      if (error instanceof SendBufferError)
        this.disconnect(connectionGeneration, error.reason)
      throw error
    }
  }
  private setState(next: ClientState, previous = this.connectionState): void {
    this.connectionState = next
    if (next === previous) return
    const revision = ++this.stateRevision
    for (const listener of Array.from(this.stateListeners)) {
      if (this.connectionState !== next || revision !== this.stateRevision)
        break
      if (!this.stateListeners.has(listener)) continue
      try {
        listener(next)
      } catch (error) {
        this.diagnose('state listener failed', error)
      }
    }
  }
  private waitForReconnect(): Promise<void> {
    if (!this.reconnectWait) {
      let start!: (attempt: Promise<void>) => void
      let cancel!: () => void
      const pending = new Promise<void>((resolve, reject) => {
        start = resolve
        cancel = () => reject(new ClientError('CLOSED', 'Reconnect cancelled'))
      })
      this.reconnectWait = { cancel, pending, start }
    }
    return this.reconnectWait.pending
  }
}
