import type { RequestFrame } from '../protocol/envelope'
import type { HandshakeLimits } from '../protocol/limits'
import type { NegotiatedExtensions } from '../protocol/session'
import type { Timers } from '../runtime/timers'
import type { TextTransport, TransportCloseReason } from '../transport/types'
import type {
  Authenticate,
  ConnectionHandle,
  ExtensionHandlers,
  Principal,
  RegisteredExtension,
  RequestObservation,
  SessionInfo,
} from './types'

import { classifyFrame, readCorrelationId } from '../protocol/envelope'
import { ProtocolError } from '../protocol/errors'
import {
  decodeAuthenticationParams,
  decodeHandshakeOffer,
  decodePrincipal,
  negotiateExtensions,
} from '../protocol/session'
import { PROTOCOL_VERSION } from '../protocol/version'
import { HeartbeatMonitor } from '../runtime/heartbeat'
import { InFlightRegistry } from '../runtime/in-flight'
import { SendBufferError, sendWithBudget } from '../runtime/send-budget'
import { subscribeToTransport } from '../transport/subscription'
import { exceedsByteLimit } from '../transport/utf8'

type ConnectionOptions = Readonly<{
  authenticate?: Authenticate
  diagnostics?: (message: string, error?: unknown) => void
  findExtension(id: string): RegisteredExtension | undefined
  heartbeat: Readonly<{ intervalMs: number; timeoutMs: number }>
  limits: Readonly<HandshakeLimits>
  maxMethodInFlightRequests: number
  maxSendBufferBytes: number
  onAuthenticated(connection: ServerConnection): void
  onClose(
    connection: ServerConnection,
    session: Readonly<SessionInfo>,
    reason?: TransportCloseReason,
  ): void
  onRequestCompleted?: (observation: Readonly<RequestObservation>) => void
  reserve(method: string, core: boolean): (() => void) | undefined
  timers: Timers
}>

type ExtensionHandler = ExtensionHandlers[string]

/** 单连接分派与会话；不持有服务本身或业务数据。 */
export class ServerConnection implements ConnectionHandle {
  get session(): Readonly<SessionInfo> {
    return {
      ...this.sessionMeta,
      principal: this.principal ? { ...this.principal } : undefined,
    }
  }

  private readonly activeHandlersByMethod = new Map<string, number>()
  private authenticating = false
  private closed = false
  private readonly heartbeat: HeartbeatMonitor
  private readonly inFlight: InFlightRegistry<AbortController>
  private negotiated?: NegotiatedExtensions
  private readonly perMethodLimit: number
  private principal?: Principal
  private requestSequence = 0
  private unsubscribe?: () => void

  constructor(
    private readonly transport: TextTransport,
    private readonly sessionMeta: SessionInfo,
    private readonly options: ConnectionOptions,
  ) {
    this.inFlight = new InFlightRegistry(options.limits.maxInFlightRequests)
    this.perMethodLimit = Math.min(
      options.maxMethodInFlightRequests,
      Math.max(1, this.inFlight.max - 1),
    )
    this.heartbeat = new HeartbeatMonitor(options.heartbeat, options.timers, {
      onTimeout: () =>
        this.close({ kind: 'policy', message: 'heartbeat timeout' }),
      ping: () => this.sendOrClose({ ctl: 'ping' }),
    })
  }

  close(reason?: TransportCloseReason): void {
    if (this.closed) return
    this.cleanup(reason)
    try {
      this.transport.close(reason)
    } catch (error) {
      this.diagnose('transport close failed', error)
    }
  }

  emit(event: string, params: unknown): void {
    const definition = this.negotiated?.events.get(event)
    if (
      !definition ||
      (definition.access === 'authenticated' && !this.principal)
    )
      throw new ProtocolError('METHOD_NOT_FOUND')
    const payload = definition.params.encode(params)
    try {
      this.send({ event, params: payload })
    } catch (error) {
      this.close({ kind: 'internal', message: 'send failed' })
      throw error
    }
  }

  start(): void {
    this.unsubscribe = subscribeToTransport(
      this.transport,
      {
        close: (reason) => this.cleanup(reason),
        message: (text) => this.receive(text),
      },
      () => !this.closed,
      (error) => this.diagnose('transport unsubscribe failed', error),
    )
  }

  private async authenticate(params: unknown, signal: AbortSignal) {
    const authenticate = this.options.authenticate
    if (!authenticate) throw new ProtocolError('METHOD_NOT_FOUND')
    const { credentials } = decodeAuthenticationParams(params)
    this.authenticating = true
    try {
      const result = await authenticate(credentials, {
        origin: this.sessionMeta.origin,
        signal,
      })
      if (signal.aborted) throw new ProtocolError('REQUEST_CANCELLED')
      const principal = decodePrincipal(result)
      if (signal.aborted) throw new ProtocolError('REQUEST_CANCELLED')
      this.principal = principal
      this.options.onAuthenticated(this)
      return { principal }
    } catch {
      throw new ProtocolError(
        signal.aborted ? 'REQUEST_CANCELLED' : 'AUTHENTICATION_FAILED',
      )
    } finally {
      this.authenticating = false
    }
  }

  private cleanup(reason?: TransportCloseReason): void {
    if (this.closed) return
    const session = this.session
    this.closed = true
    this.negotiated = undefined
    this.principal = undefined
    this.heartbeat.stop()
    const unsubscribe = this.unsubscribe
    this.unsubscribe = undefined
    unsubscribe?.()
    this.inFlight.clear((_id, controller) => controller.abort())
    this.options.onClose(this, session, reason)
  }

  private diagnose(message: string, error: unknown): void {
    try {
      this.options.diagnostics?.(message, error)
    } catch {
      return
    }
  }

  private async dispatchRequest(
    frame: RequestFrame,
    handler: ExtensionHandler | undefined,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (frame.method === 'handshake') return this.handshake(frame.params)
    if (!this.negotiated) throw new ProtocolError('HANDSHAKE_REQUIRED')
    if (frame.method === 'session.authenticate')
      return this.authenticate(frame.params, signal)

    const definition = this.negotiated.methods.get(frame.method)
    if (!definition || !handler) throw new ProtocolError('METHOD_NOT_FOUND')
    if (definition.access === 'authenticated' && !this.principal)
      throw new ProtocolError('AUTHENTICATION_REQUIRED')
    let input: unknown
    try {
      input = definition.params.decode(frame.params)
    } catch (error) {
      throw error instanceof ProtocolError
        ? error
        : new ProtocolError('INVALID_PARAMS')
    }
    if (signal.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    const result = await handler(input, {
      emit: (event, payload) => this.emit(event, payload),
      session: this.session,
      signal,
    })
    if (signal.aborted) throw new ProtocolError('REQUEST_CANCELLED')
    try {
      return definition.result.encode(result)
    } catch {
      throw new Error('Invalid handler result')
    }
  }

  private handshake(params: unknown) {
    const negotiated = negotiateExtensions(
      decodeHandshakeOffer(params),
      (id) => this.options.findExtension(id)?.contract,
    )
    this.negotiated = negotiated
    if (!this.options.authenticate) {
      this.principal = { id: 'local' }
      this.options.onAuthenticated(this)
    }
    return {
      capabilities: {
        events: [...negotiated.events.keys()],
        methods: [...negotiated.methods.keys()],
      },
      extensions: Object.fromEntries(negotiated.extensions),
      heartbeat: this.options.heartbeat,
      limits: this.options.limits,
      protocol: PROTOCOL_VERSION,
    }
  }

  /** 完成一次请求，返回实际处理结果的错误码。 */
  private async processRequest(
    frame: RequestFrame,
  ): Promise<string | undefined> {
    const { id, method } = frame
    if (this.inFlight.get(id)) {
      this.close({ kind: 'protocol', message: 'duplicate request id' })
      return 'INVALID_REQUEST'
    }
    if (method === 'handshake' && this.negotiated)
      return this.sendErrorResponse(id, new ProtocolError('INVALID_REQUEST'))
    if (
      method === 'session.authenticate' &&
      (this.principal || this.authenticating)
    )
      return this.sendErrorResponse(
        id,
        new ProtocolError('ALREADY_AUTHENTICATED'),
      )

    const core = method === 'handshake' || method === 'session.authenticate'
    const handler = core
      ? undefined
      : this.options.findExtension(method.split('.')[0])?.handlers[method]
    const running = this.tryReserveRequest(
      id,
      method,
      core,
      handler !== undefined,
    )
    if (!running)
      return this.sendErrorResponse(id, new ProtocolError('SERVER_BUSY'))
    try {
      const result = await this.dispatchRequest(frame, handler, running.signal)
      if (running.signal.aborted) throw new ProtocolError('REQUEST_CANCELLED')
      if (this.closed) return 'REQUEST_CANCELLED'
      return this.sendResult(id, result)
    } catch (error) {
      if (!this.closed) return this.sendErrorResponse(id, error)
      return running.signal.aborted ? 'REQUEST_CANCELLED' : 'INTERNAL_ERROR'
    } finally {
      running.release()
    }
  }

  private receive(text: string): void {
    if (this.closed) return
    this.heartbeat.onFrame()
    if (exceedsByteLimit(text, this.options.limits.maxMessageBytes)) {
      this.close({ kind: 'policy', message: 'message too large' })
      return
    }
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      this.close({ kind: 'protocol', message: 'invalid JSON' })
      return
    }
    const message = classifyFrame(value)
    if (message.kind === 'request') void this.request(message.frame)
    else if (message.kind === 'control') {
      if (message.frame.ctl === 'ping')
        this.sendOrClose({ ctl: 'pong', t: message.frame.t })
      if (message.frame.ctl === 'cancel-req' && message.frame.id)
        this.inFlight.get(message.frame.id)?.abort()
    } else if (message.kind === 'unknown') {
      const id = readCorrelationId(value)
      if (id) this.sendErrorResponse(id, new ProtocolError('INVALID_REQUEST'))
    }
  }

  /** 只向观察者提供请求元信息，不提供参数或响应负载。 */
  private async request(frame: RequestFrame): Promise<void> {
    const observe = this.options.onRequestCompleted
    const started = observe ? this.options.timers.now() : 0
    const sequence = observe ? ++this.requestSequence : 0
    const code = await this.processRequest(frame)
    if (!observe) return
    try {
      observe({
        code,
        durationMs: Math.max(0, this.options.timers.now() - started),
        extensions:
          !code && frame.method === 'handshake' && this.negotiated
            ? Object.fromEntries(this.negotiated.extensions)
            : undefined,
        method: frame.method,
        sequence,
        session: this.session,
      })
    } catch (error) {
      this.diagnose('request observation failed', error)
    }
  }

  private send(frame: unknown): void {
    if (this.closed) throw new Error('Connection closed')
    const text = JSON.stringify(frame)
    if (exceedsByteLimit(text, this.options.limits.maxMessageBytes))
      throw new Error('Outbound message too large')
    try {
      sendWithBudget(this.transport, text, this.options.maxSendBufferBytes)
    } catch (error) {
      if (error instanceof SendBufferError) this.close(error.reason)
      throw error
    }
  }

  private sendErrorResponse(id: string, error: unknown): string {
    const wire =
      error instanceof ProtocolError
        ? error
        : new ProtocolError('INTERNAL_ERROR')
    if (!(error instanceof ProtocolError))
      this.diagnose('handler failed', error)
    this.sendOrClose({ error: wire.toWire(), id, ok: false })
    return wire.code
  }

  private sendOrClose(frame: unknown): void {
    if (this.closed) return
    try {
      this.send(frame)
    } catch {
      this.close({ kind: 'internal', message: 'send failed' })
    }
  }

  /** 发送失败时保留内部故障码，不把关闭触发的中止误报为请求取消。 */
  private sendResult(id: string, result: unknown): string | undefined {
    try {
      this.send({ id, ok: true, result })
    } catch (error) {
      if (!this.closed) return this.sendErrorResponse(id, error)
      return 'INTERNAL_ERROR'
    }
  }

  private tryReserveRequest(
    id: string,
    method: string,
    core: boolean,
    registered: boolean,
  ) {
    const count = this.activeHandlersByMethod.get(method) ?? 0
    if (!core && count >= this.perMethodLimit) return
    const controller = new AbortController()
    if (!this.inFlight.add(id, controller)) return
    const release =
      core || registered ? this.options.reserve(method, core) : undefined
    if ((core || registered) && !release) {
      this.inFlight.remove(id)
      return
    }
    if (registered) this.activeHandlersByMethod.set(method, count + 1)
    return {
      release: () => {
        this.inFlight.remove(id)
        if (registered) {
          const remaining = (this.activeHandlersByMethod.get(method) ?? 1) - 1
          if (remaining === 0) this.activeHandlersByMethod.delete(method)
          else this.activeHandlersByMethod.set(method, remaining)
        }
        release?.()
      },
      signal: controller.signal,
    }
  }
}
