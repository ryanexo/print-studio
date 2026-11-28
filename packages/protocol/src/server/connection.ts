import type { TextTransport, TransportClose } from '../transport/types.ts'
import type { ProtocolServer } from './service.ts'
import type { Principal, SessionInfo } from './types.ts'

import { isRecord } from '../protocol/decode.ts'
import { classifyMessage, requestId } from '../protocol/envelope.ts'
import { ProtocolError } from '../protocol/errors.ts'
import { PROTOCOL_VERSION } from '../protocol/version.ts'
import { HeartbeatMonitor } from '../runtime/heartbeat.ts'
import { exceedsByteLimit } from '../transport/utf8.ts'

/** 单连接分派与会话；业务数据由宿主拥有。 */
export class ServerConnection {
  get session(): Readonly<SessionInfo> {
    return {
      ...this.meta,
      principal: this.principal ? { ...this.principal } : undefined,
    }
  }
  private authenticating = false
  private closed = false
  private readonly heartbeat: HeartbeatMonitor
  private readonly methodCounts = new Map<string, number>()
  private readonly negotiated = new Map<string, number>()
  private readonly negotiatedEvents = new Set<string>()
  private readonly negotiatedMethods = new Set<string>()
  private readonly pending = new Map<string, AbortController>()
  private principal?: Principal
  private ready = false

  private unsubscribe: () => void

  constructor(
    private readonly server: ProtocolServer,
    private readonly transport: TextTransport,
    private readonly meta: SessionInfo,
  ) {
    this.heartbeat = new HeartbeatMonitor(
      server.options.heartbeat ?? { intervalMs: 15000, timeoutMs: 10000 },
      server.timers,
      {
        onTimeout: () =>
          this.close({ kind: 'policy', message: 'heartbeat timeout' }),
        ping: () => {
          try {
            this.send({ ctl: 'ping' })
          } catch {
            this.close({ kind: 'internal', message: 'send failed' })
          }
        },
      },
    )
    this.unsubscribe = transport.subscribe({
      close: () => this.cleanup(),
      message: (text) => this.receive(text),
    })
  }
  close(reason?: TransportClose): void {
    if (this.closed) return
    this.cleanup()
    this.transport.close(reason)
  }
  /** 向当前会话发布已协商、已授权的扩展事件。 */
  emit(event: string, params: unknown): void {
    const id = event.split('.')[0]
    const ext = this.server.extension(id)
    const definition = ext?.contract.events[event]
    if (
      !definition ||
      !this.negotiatedEvents.has(event) ||
      this.negotiated.get(id) !== ext?.contract.version ||
      (definition.access === 'authenticated' && !this.principal)
    )
      throw new ProtocolError('METHOD_NOT_FOUND')
    const payload = definition.params(params)
    try {
      this.send({ event, params: payload })
    } catch (error) {
      this.close({ kind: 'internal', message: 'send failed' })
      throw error
    }
  }
  private cleanup(): void {
    if (this.closed) return
    this.closed = true
    this.heartbeat.stop()
    this.unsubscribe?.()
    for (const controller of this.pending.values()) controller.abort()
    this.pending.clear()
    this.server.removeConnection(this)
  }
  private async dispatch(
    method: string,
    params: unknown,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (method === 'handshake') {
      if (this.ready) throw new ProtocolError('INVALID_REQUEST')
      if (
        !isRecord(params) ||
        !Array.isArray(params.protocol) ||
        !params.protocol.includes(PROTOCOL_VERSION) ||
        !isRecord(params.extensions)
      )
        throw new ProtocolError('PROTOCOL_MISMATCH')
      const capabilities = isRecord(params.capabilities)
        ? params.capabilities
        : {}
      const offeredMethods = Array.isArray(capabilities.methods)
        ? capabilities.methods
        : []
      const offeredEvents = Array.isArray(capabilities.events)
        ? capabilities.events
        : []
      if (
        Object.keys(params.extensions).length > 64 ||
        offeredMethods.length > 16384 ||
        offeredEvents.length > 16384
      )
        throw new ProtocolError('INVALID_PARAMS')
      for (const [id, version] of Object.entries(params.extensions)) {
        const extension = this.server.extension(id)
        if (!extension || extension.contract.version !== version) continue
        this.negotiated.set(id, version as number)
        for (const name of offeredMethods)
          if (
            typeof name === 'string' &&
            Object.hasOwn(extension.contract.methods, name)
          )
            this.negotiatedMethods.add(name)
        for (const name of offeredEvents)
          if (
            typeof name === 'string' &&
            Object.hasOwn(extension.contract.events, name)
          )
            this.negotiatedEvents.add(name)
      }
      this.ready = true
      if (
        !this.server.options.authenticate &&
        this.server.options.allowUnauthenticated
      )
        this.principal = { id: 'local' }
      return {
        capabilities: {
          events: [...this.negotiatedEvents],
          methods: [...this.negotiatedMethods],
        },
        extensions: Object.fromEntries(this.negotiated),
        heartbeat: this.server.options.heartbeat ?? {
          intervalMs: 15000,
          timeoutMs: 10000,
        },
        limits: this.server.limitsSnapshot,
        protocol: PROTOCOL_VERSION,
      }
    }
    if (!this.ready) throw new ProtocolError('HANDSHAKE_REQUIRED')
    if (method === 'session.authenticate') {
      if (!this.server.options.authenticate)
        throw new ProtocolError('METHOD_NOT_FOUND')
      if (this.principal || this.authenticating)
        throw new ProtocolError('ALREADY_AUTHENTICATED')
      if (!isRecord(params) || !Object.hasOwn(params, 'credentials'))
        throw new ProtocolError('INVALID_PARAMS')
      this.authenticating = true
      try {
        let principal: Principal
        try {
          principal = await this.server.options.authenticate(
            params.credentials,
            { origin: this.meta.origin, signal },
          )
        } catch {
          throw new ProtocolError(
            signal.aborted ? 'REQUEST_CANCELLED' : 'AUTHENTICATION_FAILED',
          )
        }
        if (signal.aborted || this.closed)
          throw new ProtocolError('REQUEST_CANCELLED')
        if (
          !principal ||
          typeof principal.id !== 'string' ||
          principal.id.length < 1 ||
          principal.id.length > 128 ||
          (principal.name !== undefined && typeof principal.name !== 'string')
        )
          throw new ProtocolError('AUTHENTICATION_FAILED')
        this.principal = { id: principal.id, name: principal.name }
        return { principal: this.principal }
      } finally {
        this.authenticating = false
      }
    }
    const id = method.split('.')[0]
    const ext = this.server.extension(id)
    const definition = ext?.contract.methods[method]
    const handler = ext?.handlers[method]
    if (
      !definition ||
      !handler ||
      !this.negotiatedMethods.has(method) ||
      this.negotiated.get(id) !== ext?.contract.version
    )
      throw new ProtocolError('METHOD_NOT_FOUND')
    if (definition.access === 'authenticated' && !this.principal)
      throw new ProtocolError('AUTHENTICATION_REQUIRED')
    let input: unknown
    try {
      input = definition.params(params)
    } catch (error) {
      throw error instanceof ProtocolError
        ? error
        : new ProtocolError('INVALID_PARAMS')
    }
    const result = await handler(input, {
      emit: (event, payload) => this.emit(event, payload),
      session: this.session,
      signal,
    })
    try {
      return definition.result(result)
    } catch {
      throw new Error('Invalid handler result')
    }
  }

  private receive(text: string): void {
    if (this.closed) return
    this.heartbeat.onFrame()
    if (exceedsByteLimit(text, this.server.limits.maxMessageBytes)) {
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
    const message = classifyMessage(value)
    if (message.kind === 'control') {
      if (message.frame.ctl === 'ping') {
        try {
          this.send({ ctl: 'pong', t: message.frame.t })
        } catch {
          this.close({ kind: 'internal', message: 'send failed' })
        }
      }
      if (message.frame.ctl === 'cancel-req' && message.frame.id)
        this.pending.get(message.frame.id)?.abort()
    } else if (message.kind === 'request') void this.request(message.frame)
    else if (message.kind === 'unknown') {
      const id = requestId(value)
      if (id) {
        try {
          this.send({
            error: new ProtocolError('INVALID_REQUEST').toWire(),
            id,
            ok: false,
          })
        } catch {
          this.close({ kind: 'internal', message: 'send failed' })
        }
      }
    }
  }

  private async request(frame: {
    id: string
    method: string
    params: unknown
  }): Promise<void> {
    if (this.pending.has(frame.id)) {
      this.close({ kind: 'protocol', message: 'duplicate request id' })
      return
    }
    const core =
      frame.method === 'handshake' || frame.method === 'session.authenticate'
    if (
      !core &&
      (this.methodCounts.get(frame.method) ?? 0) >=
        Math.min(
          this.server.limits.maxMethodInFlightRequests,
          Math.max(1, this.server.limits.maxInFlightRequests - 1),
        )
    ) {
      try {
        this.send({
          error: new ProtocolError('SERVER_BUSY').toWire(),
          id: frame.id,
          ok: false,
        })
      } catch {
        this.close({ kind: 'internal', message: 'send failed' })
      }
      return
    }
    if (frame.method === 'handshake' && this.ready) {
      try {
        this.send({
          error: new ProtocolError('INVALID_REQUEST').toWire(),
          id: frame.id,
          ok: false,
        })
      } catch {
        this.close({ kind: 'internal', message: 'send failed' })
      }
      return
    }
    if (
      frame.method === 'session.authenticate' &&
      (this.principal || this.authenticating)
    ) {
      try {
        this.send({
          error: new ProtocolError('ALREADY_AUTHENTICATED').toWire(),
          id: frame.id,
          ok: false,
        })
      } catch {
        this.close({ kind: 'internal', message: 'send failed' })
      }
      return
    }
    const reservation =
      this.pending.size >= this.server.limits.maxInFlightRequests
        ? 'full'
        : this.server.acquire(frame.method, core)
    if (reservation === 'full') {
      try {
        this.send({
          error: new ProtocolError('SERVER_BUSY').toWire(),
          id: frame.id,
          ok: false,
        })
      } catch {
        this.close({ kind: 'internal', message: 'send failed' })
      }
      return
    }
    const controller = new AbortController()
    this.pending.set(frame.id, controller)
    if (reservation === 'acquired')
      this.methodCounts.set(
        frame.method,
        (this.methodCounts.get(frame.method) ?? 0) + 1,
      )
    try {
      const result = await this.dispatch(
        frame.method,
        frame.params,
        controller.signal,
      )
      if (controller.signal.aborted)
        throw new ProtocolError('REQUEST_CANCELLED')
      if (!this.closed) this.send({ id: frame.id, ok: true, result })
    } catch (error) {
      if (!this.closed) {
        const wire =
          error instanceof ProtocolError
            ? error
            : new ProtocolError('INTERNAL_ERROR')
        if (!(error instanceof ProtocolError)) {
          try {
            this.server.options.diagnostics?.('handler failed', error)
          } catch {
            /* 宿主诊断失败不影响协议响应。 */
          }
        }
        try {
          this.send({ error: wire.toWire(), id: frame.id, ok: false })
        } catch {
          this.close({ kind: 'internal', message: 'send failed' })
        }
      }
    } finally {
      this.pending.delete(frame.id)
      if (reservation === 'acquired') {
        const count = this.methodCounts.get(frame.method) ?? 0
        if (count <= 1) this.methodCounts.delete(frame.method)
        else this.methodCounts.set(frame.method, count - 1)
        this.server.release(frame.method)
      } else if (reservation === 'core') this.server.release(frame.method, true)
    }
  }

  private send(frame: unknown): void {
    if (this.closed) throw new Error('Connection closed')
    const text = JSON.stringify(frame)
    if (exceedsByteLimit(text, this.server.limits.maxMessageBytes))
      throw new Error('Outbound message too large')
    this.transport.send(text)
  }
}
