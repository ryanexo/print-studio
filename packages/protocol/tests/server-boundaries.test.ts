import { setImmediate as nextTurn } from 'node:timers/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ExtensionContract } from '../src/protocol/contract'
import type { Timers } from '../src/runtime/timers'
import type { ServerOptions } from '../src/server/server'
import type { ExtensionHandlers, Principal } from '../src/server/types'
import type { TransportCloseReason } from '../src/transport/types'

import { identityDecoder, jsonPayload } from '../src/protocol/contract'
import { isRecord } from '../src/protocol/decode'
import { ProtocolError } from '../src/protocol/errors'
import { Server } from '../src/server/server'
import { createLoopbackPair } from '../src/transport/loopback'
import { deferred } from './deferred'

afterEach(() => {
  vi.useRealTimers()
})

const record = (value: unknown): Record<string, unknown> => {
  if (!isRecord(value)) throw new Error('invalid')
  return value
}

const ext: ExtensionContract = {
  events: {
    'demo.changed': { access: 'authenticated', params: jsonPayload(record) },
  },
  id: 'demo',
  methods: {
    'demo.echo': {
      access: 'negotiated',
      params: jsonPayload(record),
      result: jsonPayload(record),
    },
    'demo.slow': {
      access: 'authenticated',
      params: jsonPayload(record),
      result: jsonPayload(record),
    },
  },
  version: 1,
}

const baseHandlers: ExtensionHandlers = {
  'demo.echo': async (value: unknown) => value,
  'demo.slow': async () => ({}),
}

const makeExt = (id: string, methodCount = 1): ExtensionContract => ({
  events: {},
  id,
  methods: Object.fromEntries(
    Array.from({ length: methodCount }, (_, i) => [
      `${id}.m${i}`,
      {
        access: 'negotiated',
        params: jsonPayload(identityDecoder),
        result: jsonPayload(identityDecoder),
      },
    ]),
  ),
  version: 1,
})

const makeHandlers = (contract: ExtensionContract): ExtensionHandlers =>
  Object.fromEntries(
    Object.keys(contract.methods).map((name) => [name, async () => ({})]),
  )

interface Wire {
  closeCount: number
  closed?: TransportCloseReason
  inbound: Record<string, unknown>[]
}

function attach(server: Server, origin?: string) {
  const pair = createLoopbackPair()
  const wire: Wire = { closeCount: 0, inbound: [] }
  pair.client.subscribe({
    close: (reason?: TransportCloseReason) => {
      wire.closeCount++
      wire.closed = reason
    },
    message: (text: string) =>
      wire.inbound.push(JSON.parse(text) as Record<string, unknown>),
  })
  const conn = server.acceptConnection(pair.server, origin ? { origin } : {})
  const send = async (frame: unknown): Promise<void> => {
    pair.client.send(JSON.stringify(frame))
    await nextTurn()
  }
  const sendText = async (text: string): Promise<void> => {
    pair.client.send(text)
    await nextTurn()
  }
  return { conn, pair, send, sendText, wire }
}

const last = (wire: Wire): Record<string, unknown> | undefined =>
  wire.inbound[wire.inbound.length - 1]
const errorOf = (wire: Wire): string | undefined =>
  (last(wire)?.error as undefined | { code?: string })?.code

async function until(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (condition()) return
    await nextTurn()
  }
  throw new Error('condition not met within budget')
}

const handshake = async (
  send: (frame: unknown) => Promise<void>,
  methods: string[] = ['demo.echo'],
  events: string[] = [],
): Promise<void> => {
  await send({
    id: 'hs',
    method: 'handshake',
    params: {
      capabilities: { events, methods },
      extensions: { demo: 1 },
      protocol: [1],
    },
  })
}

const authenticate = async (
  send: (frame: unknown) => Promise<void>,
  id: string,
  credentials: unknown,
): Promise<void> => {
  await send({ id, method: 'session.authenticate', params: { credentials } })
}

interface AuthGate {
  settle: (value: null | Principal) => void
  signal: AbortSignal
}

function gatedAuthServer(extra: Partial<ServerOptions> = {}) {
  const gates = new Map<string, AuthGate>()
  const server = new Server({
    authenticate: async (credentials, context) => {
      const gate = deferred<null | Principal>()
      gates.set(String(credentials), {
        settle: gate.resolve,
        signal: context.signal,
      })
      const principal = await gate.promise
      if (!principal) throw new Error('rejected')
      return principal
    },
    ...extra,
  })
  server.registerExtension(ext, baseHandlers)
  return { gates, server }
}

describe('server construction and budgets', () => {
  it('requires an explicit authentication policy', () => {
    expect(() => new Server({})).toThrow(RangeError)
    expect(() => new Server({ allowUnauthenticated: false })).toThrow(
      RangeError,
    )
    expect(() => new Server({ allowUnauthenticated: true })).not.toThrow()
    expect(
      () => new Server({ authenticate: async () => ({ id: 'u' }) }),
    ).not.toThrow()
  })

  it.each([
    ['maxConnections', { maxConnections: 0 }],
    ['maxConnections over cap', { maxConnections: 65537 }],
    ['maxInFlightRequests', { maxInFlightRequests: 0 }],
    ['maxGlobalInFlightRequests', { maxGlobalInFlightRequests: 0 }],
    ['maxMethodInFlightRequests', { maxMethodInFlightRequests: 0 }],
    ['maxMessageBytes', { maxMessageBytes: 0 }],
    ['maxMessageBytes over cap', { maxMessageBytes: 2147483648 }],
    ['maxSendBufferBytes', { maxSendBufferBytes: 0 }],
  ])('rejects out-of-range limit %s', (_label, limits) => {
    expect(() => new Server({ allowUnauthenticated: true, limits })).toThrow(
      RangeError,
    )
  })

  it('accepts boundary limits and freezes the snapshot', () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: {
        maxConnections: 65536,
        maxGlobalInFlightRequests: 1000000,
        maxInFlightRequests: 65536,
        maxMessageBytes: 2147483647,
        maxMethodInFlightRequests: 1000000,
        maxSendBufferBytes: 2147483647,
      },
    })
    expect(server.limits).toEqual({
      maxConnections: 65536,
      maxGlobalInFlightRequests: 1000000,
      maxInFlightRequests: 65536,
      maxMessageBytes: 2147483647,
      maxMethodInFlightRequests: 1000000,
      maxSendBufferBytes: 2147483647,
    })
    expect(Object.isFrozen(server.limits)).toBe(true)
    expect(server.advertisedLimits).toEqual({
      maxInFlightRequests: 65536,
      maxMessageBytes: 2147483647,
    })
    expect(() => {
      ;(server.limits as unknown as { maxConnections: number }).maxConnections =
        1
    }).toThrow(TypeError)
  })

  it.each([
    ['zero heartbeat interval', { intervalMs: 0, timeoutMs: 1000 }],
    ['zero heartbeat timeout', { intervalMs: 1000, timeoutMs: 0 }],
    [
      'non-integer heartbeat interval',
      { intervalMs: Number.NaN, timeoutMs: 1000 },
    ],
  ])('rejects %s', (_label, heartbeat) => {
    expect(() => new Server({ allowUnauthenticated: true, heartbeat })).toThrow(
      RangeError,
    )
  })

  it('exposes the injected timers', () => {
    const timers: Timers = {
      clearTimeout: (handle) => clearTimeout(handle as never),
      now: () => Date.now(),
      setTimeout: (callback, ms) => setTimeout(callback, ms) as unknown,
    }
    const server = new Server({ allowUnauthenticated: true, timers })
    expect(server.timers).toBe(timers)
  })
})

describe('extension registration', () => {
  it('requires handlers to mirror the contract methods exactly', () => {
    const server = new Server({ allowUnauthenticated: true })
    expect(() =>
      server.registerExtension(ext, {
        'demo.echo': async (value: unknown) => value,
      }),
    ).toThrow('Handlers must match extension methods')
    expect(() =>
      server.registerExtension(ext, {
        'demo.echo': async (value: unknown) => value,
        'demo.extra': async () => ({}),
        'demo.slow': async () => ({}),
      }),
    ).toThrow('Handlers must match extension methods')
    expect(() =>
      server.registerExtension(ext, {
        'demo.echo': async (value: unknown) => value,
        'demo.slow': 'not a function' as unknown as () => Promise<unknown>,
      }),
    ).toThrow('Handlers must match extension methods')
    expect(() => server.registerExtension(ext, baseHandlers)).not.toThrow()
    server.close()
  })

  it('enforces extension and capability caps', () => {
    const server = new Server({ allowUnauthenticated: true })
    for (let i = 0; i < 64; i++) {
      const contract = makeExt(`e${i}`)
      server.registerExtension(contract, makeHandlers(contract))
    }
    const overflow = makeExt('e64')
    expect(() =>
      server.registerExtension(overflow, makeHandlers(overflow)),
    ).toThrow('Too many extensions')
    server.close()

    const bounded = new Server({ allowUnauthenticated: true })
    const big = makeExt('big', 200)
    bounded.registerExtension(big, makeHandlers(big))
    const fill = makeExt('fill', 56)
    bounded.registerExtension(fill, makeHandlers(fill))
    const over = makeExt('over', 1)
    expect(() => bounded.registerExtension(over, makeHandlers(over))).toThrow(
      'Too many capabilities',
    )
    bounded.close()
  })

  it('rejects duplicate and invalid contracts', () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    expect(() => server.registerExtension(ext, baseHandlers)).toThrow(
      'Duplicate extension',
    )
    expect(() =>
      server.registerExtension({ ...ext, id: 'BAD' }, baseHandlers),
    ).toThrow(RangeError)
    server.close()
  })

  it('freezes registered contracts and ignores later edits to the source', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const source: ExtensionContract = {
      ...ext,
      events: { ...ext.events },
      methods: { ...ext.methods },
    }
    server.registerExtension(source, baseHandlers)
    const registered = server.findExtension('demo')
    expect(Object.isFrozen(registered?.contract.methods)).toBe(true)
    Object.assign(source.methods, {
      'demo.late': {
        access: 'negotiated',
        params: jsonPayload(record),
        result: jsonPayload(record),
      },
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.late'])
    expect(last(wire)?.ok).toBe(true)
    await send({ id: 'late', method: 'demo.late', params: {} })
    expect(errorOf(wire)).toBe('METHOD_NOT_FOUND')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('refuses registration after acceptance or close', () => {
    const server = new Server({ allowUnauthenticated: true })
    const { pair } = attach(server)
    expect(() => server.registerExtension(ext, baseHandlers)).toThrow()
    pair.disconnect()
    server.close()
    const closed = new Server({ allowUnauthenticated: true })
    closed.close()
    expect(() => closed.registerExtension(ext, baseHandlers)).toThrow()
  })
})

describe('connection admission', () => {
  it('releases the subscription when the transport is already closed', () => {
    const server = new Server({ allowUnauthenticated: true })
    const unsubscribe = vi.fn()
    server.acceptConnection({
      bufferedBytes: () => 0,
      close() {},
      send() {},
      subscribe(listener) {
        listener.close()
        return unsubscribe
      },
    })

    expect(server.connectionCount).toBe(0)
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    server.close()
  })

  it('releases the connection slot if transport subscription fails', () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxConnections: 1 },
    })
    const pair = createLoopbackPair()
    const close = vi.spyOn(pair.server, 'close')
    try {
      expect(() =>
        server.acceptConnection({
          ...pair.server,
          subscribe() {
            throw new Error('subscribe failed')
          },
        }),
      ).toThrow('subscribe failed')
      expect(close).toHaveBeenCalledTimes(1)
      expect(server.connectionCount).toBe(0)
      expect(attach(server).conn).toBeDefined()
    } finally {
      server.close()
    }
  })
  it('refuses connections beyond the cap and re-admits after release', () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxConnections: 1 },
    })
    const first = attach(server)
    expect(first.conn?.session.id).toBe('session-1')
    const refused = createLoopbackPair()
    const refusedClosed: (TransportCloseReason | undefined)[] = []
    refused.client.subscribe({
      close: (reason?: TransportCloseReason) => refusedClosed.push(reason),
      message: () => {},
    })
    expect(server.acceptConnection(refused.server)).toBeUndefined()
    expect(refusedClosed).toEqual([
      { kind: 'policy', message: 'connection limit reached' },
    ])
    first.pair.disconnect()
    expect(server.connectionCount).toBe(0)
    const third = attach(server)
    expect(third.conn?.session.id).toBe('session-2')
    server.close()
  })

  it('refuses connections after the service closes', () => {
    const server = new Server({ allowUnauthenticated: true })
    server.close()
    const { wire } = attach(server)
    expect(wire.closed).toEqual({
      kind: 'policy',
      message: 'connection limit reached',
    })
  })

  it('closes every session on service close', () => {
    const server = new Server({ allowUnauthenticated: true })
    const a = attach(server)
    const b = attach(server)
    server.close()
    expect(a.wire.closed).toEqual({ kind: 'policy', message: 'service closed' })
    expect(b.wire.closed).toEqual({ kind: 'policy', message: 'service closed' })
    expect(server.connectionCount).toBe(0)
    expect(a.wire.closeCount).toBe(1)
  })

  it('disconnects only the revoked principal', async () => {
    const { gates, server } = gatedAuthServer()
    const a = attach(server)
    const b = attach(server)
    await handshake(a.send, ['demo.echo'])
    await handshake(b.send, ['demo.echo'])
    await authenticate(a.send, 'a1', 'u1')
    await authenticate(b.send, 'b1', 'u2')
    gates.get('u1')?.settle({ id: 'u1' })
    gates.get('u2')?.settle({ id: 'u2' })
    await until(
      () =>
        a.wire.inbound.some(
          (frame) => frame.id === 'a1' && frame.ok === true,
        ) &&
        b.wire.inbound.some((frame) => frame.id === 'b1' && frame.ok === true),
    )
    server.disconnectPrincipal('u1')
    expect(a.wire.closed).toEqual({
      kind: 'policy',
      message: 'authorization revoked',
    })
    expect(b.wire.closed).toBeUndefined()
    expect(b.wire.closeCount).toBe(0)
    server.disconnectPrincipal('ghost')
    expect(b.wire.closeCount).toBe(0)
    server.close()
  })
})

describe('handshake negotiation', () => {
  it('requires the handshake before any other request', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('HANDSHAKE_REQUIRED')
    expect(wire.closeCount).toBe(0)
    await handshake(send)
    expect(last(wire)?.ok).toBe(true)
    await send({ id: 'r2', method: 'demo.echo', params: { after: true } })
    expect(last(wire)).toMatchObject({
      id: 'r2',
      ok: true,
      result: { after: true },
    })
    server.close()
  })

  it.each([
    ['a version list without v1', [2, 3] as unknown],
    ['a non-array protocol', '1' as unknown],
  ])(
    'rejects %s with PROTOCOL_MISMATCH without closing',
    async (_label, protocol) => {
      const server = new Server({ allowUnauthenticated: true })
      server.registerExtension(ext, baseHandlers)
      const { send, wire } = attach(server)
      await send({
        id: 'hs',
        method: 'handshake',
        params: { capabilities: {}, extensions: {}, protocol },
      })
      expect(errorOf(wire)).toBe('PROTOCOL_MISMATCH')
      expect(wire.closeCount).toBe(0)
      server.close()
    },
  )

  it('rejects non-object handshake params and non-record extensions', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const a = attach(server)
    await a.send({ id: 'hs', method: 'handshake', params: [] })
    expect(errorOf(a.wire)).toBe('PROTOCOL_MISMATCH')
    const b = attach(server)
    await b.send({
      id: 'hs',
      method: 'handshake',
      params: { capabilities: {}, extensions: [], protocol: [1] },
    })
    expect(errorOf(b.wire)).toBe('PROTOCOL_MISMATCH')
    server.close()
  })

  it('accepts a corrected handshake after mismatches', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await send({
      id: 'hs1',
      method: 'handshake',
      params: { capabilities: {}, extensions: {}, protocol: [2] },
    })
    expect(errorOf(wire)).toBe('PROTOCOL_MISMATCH')
    await handshake(send)
    expect(last(wire)?.ok).toBe(true)
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('enforces handshake cardinality caps', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const capped = attach(server)
    await capped.send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: [], methods: [] },
        extensions: Object.fromEntries(
          Array.from({ length: 65 }, (_, i) => [`e${i}`, 1]),
        ),
        protocol: [1],
      },
    })
    expect(errorOf(capped.wire)).toBe('INVALID_PARAMS')
    const manyMethods = attach(server)
    const junk = (count: number) =>
      Array.from({ length: count }, (_, i) => `ghost.m${i}`)
    await manyMethods.send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: [], methods: junk(16385) },
        extensions: {},
        protocol: [1],
      },
    })
    expect(errorOf(manyMethods.wire)).toBe('INVALID_PARAMS')
    const boundary = attach(server)
    await boundary.send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: [], methods: junk(16384) },
        extensions: {},
        protocol: [1],
      },
    })
    expect(last(boundary.wire)?.ok).toBe(true)
    server.close()
  })

  it('filters offered capabilities by registration and version', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const junk = attach(server)
    await junk.send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: {
          events: ['demo.changed', 'ghost.e'],
          methods: ['demo.echo', 'ghost.x'],
        },
        extensions: { demo: 9, ghost: 1 },
        protocol: [1],
      },
    })
    expect(junk.wire.inbound[0]).toMatchObject({
      ok: true,
      result: { capabilities: { events: [], methods: [] }, extensions: {} },
    })
    const narrowed = attach(server)
    await narrowed.send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: {
          events: ['demo.changed', 'demo.unknown'],
          methods: ['demo.echo', 'demo.slow', 'demo.unknown'],
        },
        extensions: { demo: 1 },
        protocol: [1],
      },
    })
    expect(narrowed.wire.inbound[0]).toMatchObject({
      ok: true,
      result: {
        capabilities: {
          events: ['demo.changed'],
          methods: ['demo.echo', 'demo.slow'],
        },
        extensions: { demo: 1 },
      },
    })
    server.close()
  })

  it('returns the documented handshake result shape', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      heartbeat: { intervalMs: 250, timeoutMs: 750 },
      limits: { maxInFlightRequests: 4, maxMessageBytes: 4096 },
    })
    server.registerExtension(ext, baseHandlers)
    const { conn, send, wire } = attach(server, 'https://app.example')
    await send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: ['demo.changed'], methods: ['demo.echo'] },
        extensions: { demo: 1 },
        protocol: [1],
      },
    })
    expect(wire.inbound[0]).toEqual({
      id: 'hs',
      ok: true,
      result: {
        capabilities: { events: ['demo.changed'], methods: ['demo.echo'] },
        extensions: { demo: 1 },
        heartbeat: { intervalMs: 250, timeoutMs: 750 },
        limits: { maxInFlightRequests: 4, maxMessageBytes: 4096 },
        protocol: 1,
      },
    })
    expect(conn?.session.principal).toEqual({ id: 'local' })
    expect(conn?.session.origin).toBe('https://app.example')
    server.close()
  })

  it('rejects a repeated handshake without closing', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await handshake(send)
    expect(last(wire)?.ok).toBe(true)
    await handshake(send)
    expect(errorOf(wire)).toBe('INVALID_REQUEST')
    expect(wire.closeCount).toBe(0)
    server.close()
  })
})

describe('dispatch and budgets', () => {
  it('reports METHOD_NOT_FOUND for unregistered and unnegotiated methods', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await handshake(send, [])
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('METHOD_NOT_FOUND')
    await send({ id: 'r2', method: 'ghost.echo', params: {} })
    expect(errorOf(wire)).toBe('METHOD_NOT_FOUND')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('passes decoder-thrown protocol errors through unchanged', async () => {
    const strict: ExtensionContract = {
      events: {},
      id: 'strict',
      methods: {
        'strict.run': {
          access: 'negotiated',
          params: jsonPayload(() => {
            throw new ProtocolError('STRICT_REJECTED', 'rejected by decoder')
          }),
          result: jsonPayload(record),
        },
      },
      version: 1,
    }
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(strict, { 'strict.run': async () => ({}) })
    const { send, wire } = attach(server)
    await send({
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: [], methods: ['strict.run'] },
        extensions: { strict: 1 },
        protocol: [1],
      },
    })
    await send({ id: 's1', method: 'strict.run', params: {} })
    expect(last(wire)?.error).toMatchObject({
      code: 'STRICT_REJECTED',
      message: 'rejected by decoder',
    })
    server.close()
  })

  it('normalizes handler failures into INTERNAL_ERROR and reports diagnostics', async () => {
    const diagnostics = vi.fn()
    const server = new Server({
      allowUnauthenticated: true,
      diagnostics,
    })
    server.registerExtension(ext, {
      'demo.echo': async () => {
        throw new RangeError('boom')
      },
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send)
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('INTERNAL_ERROR')
    expect(diagnostics).toHaveBeenCalledWith(
      'handler failed',
      expect.anything(),
    )
    expect(diagnostics.mock.calls[0]?.[1]).toBeInstanceOf(RangeError)
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('reports invalid handler results as INTERNAL_ERROR', async () => {
    const diagnostics = vi.fn()
    const server = new Server({
      allowUnauthenticated: true,
      diagnostics,
    })
    server.registerExtension(ext, {
      'demo.echo': async () => 42,
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send)
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('INTERNAL_ERROR')
    expect(diagnostics).toHaveBeenCalledWith(
      'handler failed',
      expect.anything(),
    )
    server.close()
  })

  it('survives diagnostics callback failures', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      diagnostics: () => {
        throw new Error('diagnostics dead')
      },
    })
    server.registerExtension(ext, {
      'demo.echo': async () => {
        throw new Error('boom')
      },
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send)
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('INTERNAL_ERROR')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('answers unclassifiable frames carrying an id and stays silent otherwise', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await send({ id: 'u1', junk: true })
    expect(errorOf(wire)).toBe('INVALID_REQUEST')
    expect(last(wire)?.id).toBe('u1')
    await send({ id: 'u2', method: 'm' })
    expect(errorOf(wire)).toBe('INVALID_REQUEST')
    const count = wire.inbound.length
    await send({ junk: true })
    await send({ id: 'srv', ok: true, result: 1 })
    await send({ event: 'ghost.changed', params: {} })
    await send({ ctl: 'pong' })
    await send({ ctl: 'cancel-req', id: 'ghost' })
    expect(wire.inbound.length).toBe(count)
    expect(wire.closeCount).toBe(0)
    await handshake(send)
    expect(last(wire)?.ok).toBe(true)
    server.close()
  })

  it('closes on invalid JSON', () => {
    const server = new Server({ allowUnauthenticated: true })
    const { pair, wire } = attach(server)
    pair.client.send('not-json')
    expect(wire.closed).toEqual({ kind: 'protocol', message: 'invalid JSON' })
    expect(server.connectionCount).toBe(0)
    server.close()
  })

  it('closes on oversized inbound messages and accepts the byte boundary', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxMessageBytes: 512 },
    })
    server.registerExtension(ext, baseHandlers)
    const over = attach(server)
    over.pair.client.send('x'.repeat(600))
    expect(over.wire.closed).toEqual({
      kind: 'policy',
      message: 'message too large',
    })

    const { sendText, wire } = attach(server)
    const frame = {
      id: 'hs',
      method: 'handshake',
      params: {
        capabilities: { events: [], methods: [] },
        extensions: {},
        pad: '',
        protocol: [1],
      },
    }
    const base = JSON.stringify(frame)
    const atLimit = JSON.stringify({
      ...frame,
      params: { ...frame.params, pad: 'x'.repeat(512 - base.length) },
    })
    await sendText(atLimit)
    expect(last(wire)?.ok).toBe(true)
    const overLimit = JSON.stringify({
      ...frame,
      params: { ...frame.params, pad: 'x'.repeat(513 - base.length) },
    })
    await sendText(overLimit)
    expect(wire.closed).toEqual({
      kind: 'policy',
      message: 'message too large',
    })
    server.close()
  })

  it('aborts pending requests on cancel-req and restores budgets', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const handlers = new Map<
      string,
      { resolve: (value: object) => void; signal?: AbortSignal }
    >()
    server.registerExtension(ext, {
      'demo.echo': async (value: unknown) => value,
      'demo.slow': async (params: unknown, context) => {
        const key = record(params).key as string
        const gate = deferred<object>()
        handlers.set(key, { resolve: gate.resolve, signal: context.signal })
        return gate.promise
      },
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo', 'demo.slow'])
    await send({ id: 'r1', method: 'demo.slow', params: { key: 'r1' } })
    await until(() => handlers.has('r1'))
    await send({ ctl: 'cancel-req', id: 'r1' })
    expect(handlers.get('r1')?.signal?.aborted).toBe(true)
    handlers.get('r1')?.resolve({ key: 'r1' })
    await until(() => errorOf(wire) === 'REQUEST_CANCELLED')
    await send({ id: 'r2', method: 'demo.echo', params: { ok: true } })
    expect(last(wire)).toMatchObject({
      id: 'r2',
      ok: true,
      result: { ok: true },
    })
    server.close()
  })

  it('frees the per-connection in-flight budget as requests settle', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxInFlightRequests: 3 },
    })
    const slowExt: ExtensionContract = {
      events: {},
      id: 'demo',
      methods: {
        'demo.echo': ext.methods['demo.echo'],
        'demo.pause': {
          access: 'negotiated',
          params: jsonPayload(record),
          result: jsonPayload(record),
        },
        'demo.slow': {
          access: 'negotiated',
          params: jsonPayload(record),
          result: jsonPayload(record),
        },
        'demo.wait': {
          access: 'negotiated',
          params: jsonPayload(record),
          result: jsonPayload(record),
        },
      },
      version: 1,
    }
    const handlers = new Map<string, ReturnType<typeof deferred<object>>>()
    const registerGate = (key: string): Promise<object> => {
      const gate = deferred<object>()
      handlers.set(key, gate)
      return gate.promise
    }
    server.registerExtension(slowExt, {
      'demo.echo': async (value: unknown) => value,
      'demo.pause': async (params: unknown) =>
        registerGate(record(params).key as string),
      'demo.slow': async (params: unknown) =>
        registerGate(record(params).key as string),
      'demo.wait': async (params: unknown) =>
        registerGate(record(params).key as string),
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo', 'demo.pause', 'demo.slow', 'demo.wait'])
    await send({ id: 'r1', method: 'demo.slow', params: { key: 'r1' } })
    await send({ id: 'r2', method: 'demo.pause', params: { key: 'r2' } })
    await send({ id: 'r3', method: 'demo.wait', params: { key: 'r3' } })
    await until(() => handlers.size === 3)
    await send({ id: 'r4', method: 'demo.echo', params: { key: 'r4' } })
    expect(errorOf(wire)).toBe('SERVER_BUSY')
    handlers.get('r1')?.resolve({ key: 'r1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'r1' && frame.ok === true),
    )
    await send({ id: 'r5', method: 'demo.echo', params: { key: 'r5' } })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'r5' && frame.ok === true),
    )
    handlers.get('r2')?.resolve({ key: 'r2' })
    handlers.get('r3')?.resolve({ key: 'r3' })
    await until(
      () =>
        wire.inbound.some((frame) => frame.id === 'r2' && frame.ok === true) &&
        wire.inbound.some((frame) => frame.id === 'r3' && frame.ok === true),
    )
    server.close()
  })

  it('keeps core and extension budgets independent', async () => {
    const { gates, server } = gatedAuthServer({
      limits: { maxGlobalInFlightRequests: 1 },
    })
    const a = attach(server)
    const b = attach(server)
    await handshake(a.send, ['demo.echo'])
    await handshake(b.send, ['demo.echo'])
    await authenticate(a.send, 'a1', 'u1')
    await until(() => gates.has('u1'))
    await b.send({ id: 'b1', method: 'demo.echo', params: { free: true } })
    expect(
      b.wire.inbound.some((frame) => frame.id === 'b1' && frame.ok === true),
    ).toBe(true)
    await authenticate(b.send, 'b2', 'u2')
    expect(errorOf(b.wire)).toBe('SERVER_BUSY')
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() =>
      a.wire.inbound.some((frame) => frame.id === 'a1' && frame.ok === true),
    )
    await authenticate(b.send, 'b3', 'u2')
    gates.get('u2')?.settle({ id: 'u2' })
    await until(() =>
      b.wire.inbound.some((frame) => frame.id === 'b3' && frame.ok === true),
    )
    expect(b.wire.inbound.find((frame) => frame.id === 'b3')?.result).toEqual({
      principal: { id: 'u2' },
    })
    server.close()
  })
})

describe('authentication boundaries', () => {
  it('does not switch to anonymous sessions when the caller changes options', async () => {
    const options: ServerOptions = {
      authenticate: async () => ({ id: 'trusted' }),
    }
    const server = new Server(options)
    options.authenticate = undefined
    try {
      server.registerExtension(ext, baseHandlers)
      const { conn, send, wire } = attach(server)
      await handshake(send, ['demo.slow'])
      expect(conn?.session.principal).toBeUndefined()
      await send({ id: 'before-auth', method: 'demo.slow', params: {} })
      expect(errorOf(wire)).toBe('AUTHENTICATION_REQUIRED')
      await authenticate(send, 'auth', null)
      expect(conn?.session.principal).toEqual({ id: 'trusted' })
    } finally {
      server.close()
    }
  })

  it('rejects session.authenticate once the shared local principal is bound', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const { send, wire } = attach(server)
    await handshake(send)
    await authenticate(send, 'a1', 'token')
    expect(errorOf(wire)).toBe('ALREADY_AUTHENTICATED')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('validates the credentials envelope', async () => {
    const { server } = gatedAuthServer()
    const { send, wire } = attach(server)
    await handshake(send)
    await send({ id: 'a1', method: 'session.authenticate', params: {} })
    expect(errorOf(wire)).toBe('INVALID_PARAMS')
    await send({ id: 'a2', method: 'session.authenticate', params: null })
    expect(errorOf(wire)).toBe('INVALID_PARAMS')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('reports authentication failures from the hook', async () => {
    const { gates, server } = gatedAuthServer()
    const { send, wire } = attach(server)
    await handshake(send)
    await authenticate(send, 'a1', 'u1')
    await until(() => gates.has('u1'))
    gates.get('u1')?.settle(null)
    await until(() => errorOf(wire) === 'AUTHENTICATION_FAILED')
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('rejects invalid principals and accepts valid ones with names', async () => {
    const invalidPrincipals: unknown[] = [
      null,
      undefined,
      {},
      { id: '' },
      { id: 'x'.repeat(129) },
      { id: 5 },
      { id: 'ok', name: 5 },
    ]
    const server = new Server({
      authenticate: async (credentials) => {
        if (credentials === 'valid') return { id: 'ok', name: 'User' }
        return invalidPrincipals[Number(credentials)] as Principal
      },
    })
    server.registerExtension(ext, baseHandlers)
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo'])
    for (let i = 0; i < invalidPrincipals.length; i++) {
      await authenticate(send, `a${i}`, i)
      await until(() => errorOf(wire) === 'AUTHENTICATION_FAILED')
    }
    await authenticate(send, 'ok', 'valid')
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'ok' && frame.ok === true),
    )
    expect(wire.inbound.find((frame) => frame.id === 'ok')?.result).toEqual({
      principal: { id: 'ok', name: 'User' },
    })
    server.close()
  })

  it('rejects concurrent and repeated authentication on one session', async () => {
    const { gates, server } = gatedAuthServer()
    const { send, wire } = attach(server)
    await handshake(send)
    await authenticate(send, 'a1', 'u1')
    await until(() => gates.has('u1'))
    await authenticate(send, 'a2', 'u2')
    expect(errorOf(wire)).toBe('ALREADY_AUTHENTICATED')
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'a1' && frame.ok === true),
    )
    await authenticate(send, 'a3', 'u2')
    expect(errorOf(wire)).toBe('ALREADY_AUTHENTICATED')
    server.close()
  })

  it('propagates cancellation into the authentication hook', async () => {
    const { gates, server } = gatedAuthServer()
    const { send, wire } = attach(server)
    await handshake(send)
    await authenticate(send, 'a1', 'u1')
    await until(() => gates.has('u1'))
    await send({ ctl: 'cancel-req', id: 'a1' })
    expect(gates.get('u1')?.signal.aborted).toBe(true)
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() => errorOf(wire) === 'REQUEST_CANCELLED')
    await authenticate(send, 'a2', 'u1')
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'a2' && frame.ok === true),
    )
    expect(wire.inbound.find((frame) => frame.id === 'a2')?.result).toEqual({
      principal: { id: 'u1' },
    })
    server.close()
  })

  it('hands session metadata and raw credentials to the hook', async () => {
    const seen: { credentials?: unknown; origin?: string } = {}
    const server = new Server({
      authenticate: async (credentials, context) => {
        seen.credentials = credentials
        seen.origin = context.origin
        return { id: 'u1' }
      },
    })
    server.registerExtension(ext, baseHandlers)
    const { conn, send, wire } = attach(server, 'https://app.example')
    await handshake(send)
    await authenticate(send, 'a1', { token: 't1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'a1' && frame.ok === true),
    )
    expect(seen.credentials).toEqual({ token: 't1' })
    expect(seen.origin).toBe('https://app.example')
    expect(conn?.session.principal).toEqual({ id: 'u1' })
    server.close()
  })

  it('snapshots the session immutably per access', async () => {
    const { gates, server } = gatedAuthServer()
    const { conn, send, wire } = attach(server)
    await handshake(send)
    expect(conn?.session.principal).toBeUndefined()
    await authenticate(send, 'a1', 'u1')
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'a1' && frame.ok === true),
    )
    const first = conn?.session
    const second = conn?.session
    expect(first?.principal).toEqual({ id: 'u1' })
    expect(first?.principal).not.toBe(second?.principal)
    ;(first?.principal ?? { id: '' }).name = 'hacked'
    expect(conn?.session.principal).toEqual({ id: 'u1' })
    expect(conn?.session.id).toBe(first?.id)
    server.close()
  })
})

describe('event publication', () => {
  it('refuses events outside the negotiated grant', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const { conn, send, wire } = attach(server)
    expect(() => conn?.emit('demo.changed', {})).toThrow(ProtocolError)
    expect(() => conn?.emit('ghost.changed', {})).toThrow(ProtocolError)
    expect(() => conn?.emit('changed', {})).toThrow(ProtocolError)
    await handshake(send, ['demo.echo'])
    expect(() => conn?.emit('demo.changed', {})).toThrow(ProtocolError)
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('refuses unauthorized event publication and allows it after authentication', async () => {
    const { gates, server } = gatedAuthServer()
    const { conn, send, wire } = attach(server)
    await handshake(send, ['demo.echo'], ['demo.changed'])
    expect(() => conn?.emit('demo.changed', { value: 1 })).toThrow(
      ProtocolError,
    )
    await authenticate(send, 'a1', 'u1')
    gates.get('u1')?.settle({ id: 'u1' })
    await until(() =>
      wire.inbound.some((frame) => frame.id === 'a1' && frame.ok === true),
    )
    conn?.emit('demo.changed', { value: 1 })
    expect(wire.inbound.some((frame) => frame.event === 'demo.changed')).toBe(
      true,
    )
    server.close()
  })

  it('validates event payloads before sending', async () => {
    const diagnostics = vi.fn()
    const server = new Server({
      allowUnauthenticated: true,
      diagnostics,
    })
    server.registerExtension(ext, {
      'demo.echo': async (_value: unknown, context) => {
        context.emit('demo.changed', null)
        return {}
      },
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo'], ['demo.changed'])
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('INTERNAL_ERROR')
    expect(diagnostics).toHaveBeenCalledWith(
      'handler failed',
      expect.anything(),
    )
    expect(wire.closeCount).toBe(0)
    server.close()
  })

  it('closes the connection when an event exceeds the message budget', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxMessageBytes: 1024 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (_value: unknown, context) => {
        context.emit('demo.changed', { value: 'x'.repeat(2000) })
        return {}
      },
      'demo.slow': async () => ({}),
    })
    const { conn, send, wire } = attach(server)
    await handshake(send, ['demo.echo'], ['demo.changed'])
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(wire.closed).toEqual({ kind: 'internal', message: 'send failed' })
    expect(server.connectionCount).toBe(0)
    expect(() => conn?.emit('demo.changed', {})).toThrow()
    server.close()
  })

  it('delivers events before settling the request', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (_value: unknown, context) => {
        context.emit('demo.changed', { at: 'before' })
        return { done: true }
      },
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo'], ['demo.changed'])
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    const events = wire.inbound.filter((frame) => frame.event !== undefined)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      event: 'demo.changed',
      params: { at: 'before' },
    })
    expect(wire.inbound[wire.inbound.length - 1]).toMatchObject({
      id: 'r1',
      ok: true,
      result: { done: true },
    })
    server.close()
  })
})

describe('heartbeat and transport budgets', () => {
  it('closes with an internal failure when ping delivery fails', async () => {
    vi.useFakeTimers()
    const server = new Server({
      allowUnauthenticated: true,
      heartbeat: { intervalMs: 10, timeoutMs: 20 },
    })
    const pair = createLoopbackPair()
    const wire: Wire = { closeCount: 0, inbound: [] }
    pair.client.subscribe({
      close: (reason?: TransportCloseReason) => {
        wire.closeCount++
        wire.closed = reason
      },
      message: (text: string) =>
        wire.inbound.push(JSON.parse(text) as Record<string, unknown>),
    })
    server.acceptConnection({
      ...pair.server,
      send(text: string) {
        if (text.includes('"ctl":"ping"')) throw new Error('ping pipe broken')
        pair.server.send(text)
      },
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(wire.closed).toEqual({ kind: 'internal', message: 'send failed' })
    expect(server.connectionCount).toBe(0)
  })

  it('answers INTERNAL_ERROR when a handler result exceeds the outbound budget', async () => {
    const diagnostics = vi.fn()
    const server = new Server({
      allowUnauthenticated: true,
      diagnostics,
      limits: { maxMessageBytes: 1024 },
    })
    server.registerExtension(ext, {
      'demo.echo': async () => ({ big: 'x'.repeat(2000) }),
      'demo.slow': async () => ({}),
    })
    const { send, wire } = attach(server)
    await handshake(send, ['demo.echo', 'demo.slow'])
    await send({ id: 'r1', method: 'demo.echo', params: {} })
    expect(errorOf(wire)).toBe('INTERNAL_ERROR')
    expect(wire.closeCount).toBe(0)
    expect(diagnostics).toHaveBeenCalledWith(
      'handler failed',
      expect.anything(),
    )
    await send({ id: 'r2', method: 'demo.slow', params: {} })
    expect(last(wire)).toMatchObject({ id: 'r2', ok: true, result: {} })
    server.close()
  })
})
