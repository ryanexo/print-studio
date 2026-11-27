import type { ExtensionContract } from '../protocol/contract.js'
import type { Timers } from '../runtime/timers.js'
import type { OpenTransport, TextTransport } from '../transport/types.js'

import { validateExtension } from '../protocol/contract.js'
import { integer, isRecord } from '../protocol/decode.js'
import { classifyMessage } from '../protocol/envelope.js'
import { ProtocolError } from '../protocol/errors.js'
import { decodeWireLimits } from '../protocol/limits.js'
import { PROTOCOL_VERSION } from '../protocol/version.js'
import { Cancellable, defaultTimers } from '../runtime/timers.js'
import { DesktopClientError } from './errors.js'
import { SendWindow } from './window.js'

/** 客户端装配；扩展和凭据均由调用方提供。 */
export interface ClientOptions {
  autoReconnect?: boolean
  connectTimeoutMs?: number
  credentials?: () => Promise<unknown> | unknown
  diagnostics?: (message: string, error?: unknown) => void
  extensions?: readonly ExtensionContract[]
  maxMessageBytes?: number
  maxReconnectDelayMs?: number
  open: OpenTransport
  queueCapacity?: number
  queueTimeoutMs?: number
  reconnectDelayMs?: number
  requestTimeoutMs?: number
  timers?: Timers
}

type State = 'closed' | 'connecting' | 'idle' | 'ready' | 'reconnecting'
type Pending = {
  cleanup(): void
  reject(error: unknown): void
  resolve(value: unknown): void
  timer: Cancellable
}

/** 通用通信客户端；可选自动重连，不会重发业务请求。 */
export class ProtocolClient {
  get capabilities(): Readonly<Record<string, number>> {
    return Object.fromEntries(this.negotiated)
  }
  get currentState(): State {
    return this.state
  }
  /** 当前连接协商成功的方法与事件。 */
  get supported(): Readonly<{
    events: readonly string[]
    methods: readonly string[]
  }> {
    return { events: [...this.events], methods: [...this.methods] }
  }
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
  private reconnectAttempts = 0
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

  /** 在已建立的会话中使用宿主提供的凭据认证。 */
  async authenticate(credentials: unknown): Promise<unknown> {
    if (this.state !== 'ready')
      throw new DesktopClientError('NOT_CONNECTED', 'Client is not ready')
    return this.sendRequest('session.authenticate', { credentials })
  }

  /** 关闭连接与未决请求；不会自动重发。 */
  close(): void {
    this.manualClose = true
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    this.generation++
    this.opening?.abort()
    const transport = this.transport
    this.handleClose(this.generation)
    transport?.close()
  }

  /** 建连、握手、按需认证；调用方可在断线后重新调用。 */
  connect(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve()
    if (this.connectPromise) return this.connectPromise
    this.reconnectTimer?.cancel()
    this.reconnectTimer = undefined
    this.manualClose = false
    const generation = ++this.generation
    this.state = this.reconnectAttempts ? 'reconnecting' : 'connecting'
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
      this.reconnectAttempts = 0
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

  /** 订阅已注册事件；收到事件时验证负载。 */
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

  /** 请求已协商扩展中的方法。 */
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
    if (generation !== this.generation) return
    if (this.state === 'ready') this.scheduleWatchdog(generation)
    if (new TextEncoder().encode(text).length > this.localLimit) {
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
          ),
        )
    }
    if (msg.kind === 'event') {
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
        this.options.diagnostics?.('invalid event', error)
        return
      }
      for (const fn of this.listeners.get(msg.frame.event) ?? []) {
        try {
          fn(data)
        } catch (error) {
          this.options.diagnostics?.('event listener failed', error)
        }
      }
    }
  }
  private scheduleReconnect(): void {
    if (!this.options.autoReconnect || this.manualClose || this.reconnectTimer)
      return
    this.state = 'reconnecting'
    const delay = Math.min(
      this.options.maxReconnectDelayMs ?? 30000,
      (this.options.reconnectDelayMs ?? 1000) * 2 ** this.reconnectAttempts++,
    )
    this.reconnectTimer = new Cancellable(this.timers, delay, () => {
      this.reconnectTimer = undefined
      void this.connect().catch((error) =>
        this.options.diagnostics?.('reconnect failed', error),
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
    const transport = this.transport
    if (options.signal?.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    if (!transport)
      throw new DesktopClientError(
        'CLOSED',
        'Connection closed or request cancelled',
      )
    const id = `c-${++this.seq}`
    const text = JSON.stringify({ id, method, params })
    if (new TextEncoder().encode(text).length > this.messageLimit)
      throw new DesktopClientError(
        'MESSAGE_TOO_LARGE',
        'Request exceeds message limit',
      )
    await this.window.acquire(options.signal)
    if (transport !== this.transport || options.signal?.aborted) {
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
        this.pending.delete(id)
        call.timer.cancel()
        cleanup()
        reject(error)
      }
    })
  }
}
