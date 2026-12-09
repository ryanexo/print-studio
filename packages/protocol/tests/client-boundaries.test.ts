import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ExtensionContract } from '../src/protocol/contract'
import type {
  TextTransport,
  TransportCloseReason,
} from '../src/transport/types'

import { Client } from '../src/client/client'
import { ClientError } from '../src/client/errors'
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

const baseHandlers = {
  'demo.echo': async (value: unknown) => value,
  'demo.slow': async () => ({}),
}

const baseResult = {
  capabilities: {
    events: ['demo.changed'],
    methods: ['demo.echo', 'demo.slow'],
  },
  extensions: { demo: 1 },
  heartbeat: { intervalMs: 1000, timeoutMs: 1000 },
  limits: { maxInFlightRequests: 8, maxMessageBytes: 65536 },
  protocol: 1,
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

const unusedOpen = async (): Promise<TextTransport> => {
  throw new Error('unused')
}

function pairTo(server: Server, origin?: string) {
  const pair = createLoopbackPair()
  server.acceptConnection(pair.server, origin ? { origin } : {})
  return pair
}

function wireServer(
  options: {
    handshake?: (frame: Record<string, unknown>) => object
    respond?: (frame: Record<string, unknown>) => object
  } = {},
) {
  const handshake =
    options.handshake ??
    ((frame: Record<string, unknown>) => ({
      id: frame.id,
      ok: true,
      result: baseResult,
    }))
  const pair = createLoopbackPair()
  const closed: (TransportCloseReason | undefined)[] = []
  pair.server.subscribe({
    close: (reason?: TransportCloseReason) => closed.push(reason),
    message: (text: string) => {
      const frame = JSON.parse(text) as Record<string, unknown>
      if (frame.method === 'handshake') {
        pair.server.send(JSON.stringify(handshake(frame)))
        return
      }
      const reply = options.respond?.(frame)
      if (reply) pair.server.send(JSON.stringify(reply))
    },
  })
  return { closed, pair }
}

function spyingClient(
  pair: ReturnType<typeof createLoopbackPair>,
  options: Partial<ConstructorParameters<typeof Client>[0]> = {},
) {
  const sent: Record<string, unknown>[] = []
  const client = new Client({
    ...options,
    open: async () => ({
      ...pair.client,
      send: (text: string) => {
        sent.push(JSON.parse(text) as Record<string, unknown>)
        pair.client.send(text)
      },
    }),
  })
  return { client, sent }
}

describe('client construction boundaries', () => {
  it.each([
    ['connectTimeoutMs of 0', { connectTimeoutMs: 0 }],
    ['negative connectTimeoutMs', { connectTimeoutMs: -1 }],
    ['connectTimeoutMs over the cap', { connectTimeoutMs: 2147483648 }],
    ['requestTimeoutMs of 0', { requestTimeoutMs: 0 }],
    ['queueCapacity of 0', { queueCapacity: 0 }],
    ['queueCapacity over the cap', { queueCapacity: 65537 }],
    ['queueTimeoutMs of 0', { queueTimeoutMs: 0 }],
    ['maxMessageBytes of 0', { maxMessageBytes: 0 }],
    ['reconnectDelayMs of 0', { reconnectDelayMs: 0 }],
    [
      'maxReconnectDelayMs below the initial delay',
      { maxReconnectDelayMs: 999 },
    ],
  ])('rejects %s', (_label, options) => {
    expect(() => new Client({ open: unusedOpen, ...options })).toThrow(
      RangeError,
    )
  })

  it('enforces extension registry caps', () => {
    const many = Array.from({ length: 64 }, (_, i) => makeExt(`e${i}`))
    expect(
      () => new Client({ extensions: many, open: unusedOpen }),
    ).not.toThrow()
    expect(
      () =>
        new Client({
          extensions: [...many, makeExt('e64')],
          open: unusedOpen,
        }),
    ).toThrow('Too many extensions')
    expect(
      () => new Client({ extensions: [ext, { ...ext }], open: unusedOpen }),
    ).toThrow('Duplicate extension')
    const half = makeExt('big', 200)
    const fill = makeExt('fill', 56)
    expect(
      () => new Client({ extensions: [half, fill], open: unusedOpen }),
    ).not.toThrow()
    expect(
      () =>
        new Client({
          extensions: [half, fill, makeExt('over', 1)],
          open: unusedOpen,
        }),
    ).toThrow('Too many capabilities')
    expect(
      () =>
        new Client({
          extensions: [{ ...ext, id: 'BAD' }],
          open: unusedOpen,
        }),
    ).toThrow(RangeError)
  })

  it('starts idle with empty snapshots and refuses requests', async () => {
    const client = new Client({ open: unusedOpen })
    expect(client.state).toBe('idle')
    expect(client.extensionVersions).toEqual({})
    expect(client.supportedMembers).toEqual({ events: [], methods: [] })
    await expect(client.request('demo.echo', {})).rejects.toMatchObject({
      code: 'NOT_CONNECTED',
    })
    await expect(client.authenticate('token')).rejects.toMatchObject({
      code: 'NOT_CONNECTED',
    })
    client.close()
    client.close()
    expect(client.state).toBe('closed')
  })
})

describe('connection lifecycle', () => {
  it('notifies all close listeners even if a listener closes again', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const pair = pairTo(server)
    const client = new Client({ open: async () => pair.client })
    const observed = vi.fn()
    client.subscribeState((state) => {
      if (state === 'closed') client.close()
    })
    client.subscribeState(observed)
    await client.connect()

    client.close()

    expect(observed.mock.calls.map(([state]) => state)).toEqual([
      'connecting',
      'ready',
      'closed',
    ])
  })

  it('limits the preparation authentication callback to preparation', async () => {
    const authenticate = vi.fn(() => ({ id: 'principal' }))
    const server = new Server({ authenticate })
    const pair = pairTo(server)
    const client = new Client({
      open: async () => pair.client,
      prepareSession: (preparation) => {
        expect(client.state).toBe('connecting')
        prepared.resolve(preparation.authenticate)
      },
    })
    const prepared = deferred<(credentials: unknown) => Promise<void>>()
    try {
      await client.connect()
      const authenticateDuringPreparation = await prepared.promise

      await expect(authenticateDuringPreparation('late')).rejects.toMatchObject(
        {
          code: 'CLOSED',
        },
      )
      expect(authenticate).not.toHaveBeenCalled()
      await expect(client.authenticate('current')).resolves.toEqual({
        principal: { id: 'principal' },
      })
    } finally {
      client.close()
    }
  })

  it('releases the subscription when the transport reports an already closed connection', async () => {
    const send = vi.fn()
    const unsubscribe = vi.fn()
    const client = new Client({
      open: async () => ({
        bufferedBytes: () => 0,
        close() {},
        send,
        subscribe(listener) {
          listener.close()
          return unsubscribe
        },
      }),
    })

    await expect(client.connect()).rejects.toMatchObject({ code: 'CLOSED' })
    expect(client.state).toBe('closed')
    expect(unsubscribe).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
  })

  it('dedupes concurrent connect calls and resolves repeated ones', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const pair = pairTo(server)
    const { client } = spyingClient(pair, { extensions: [ext] })
    const first = client.connect()
    const second = client.connect()
    expect(second).toBe(first)
    await first
    expect(client.state).toBe('ready')
    await expect(client.connect()).resolves.toBeUndefined()
    client.close()
    server.close()
  })

  it('reopens after an explicit close', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const client = new Client({
      extensions: [ext],
      open: async () => pairTo(server).client,
    })
    await client.connect()
    client.close()
    expect(client.state).toBe('closed')
    await client.connect()
    expect(client.state).toBe('ready')
    expect(await client.request('demo.echo', { again: true })).toEqual({
      again: true,
    })
    client.close()
    server.close()
  })

  it('rejects when the opener settles after close and closes the transport', async () => {
    const opening = deferred<TextTransport>()
    const client = new Client({ open: () => opening.promise })
    const connecting = client.connect()
    await Promise.resolve()
    client.close()
    const pair = createLoopbackPair()
    const serverClosed: (TransportCloseReason | undefined)[] = []
    pair.server.subscribe({
      close: (reason?: TransportCloseReason) => serverClosed.push(reason),
      message: () => {},
    })
    opening.resolve(pair.client)
    await expect(connecting).rejects.toMatchObject({ code: 'CLOSED' })
    expect(serverClosed).toHaveLength(1)
    expect(client.state).toBe('closed')
  })

  it('fails closed when credentials are rejected', async () => {
    const server = new Server({
      authenticate: async (value) => {
        if (value !== 'good') throw new Error('denied')
        return { id: 'u1' }
      },
    })
    server.registerExtension(ext, baseHandlers)
    const client = new Client({
      credentials: () => 'bad',
      extensions: [ext],
      open: async () => pairTo(server).client,
    })
    await expect(client.connect()).rejects.toMatchObject({
      code: 'AUTHENTICATION_FAILED',
    })
    expect(client.state).toBe('closed')
    server.close()
  })

  it('reopens immediately while the old opener is still pending', async () => {
    const opening = deferred<TextTransport>()
    const oldPair = createLoopbackPair()
    const lateClose = vi.spyOn(oldPair.client, 'close')
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const open = vi.fn(async () => pairTo(server).client)
    open.mockImplementationOnce(() => opening.promise)
    const client = new Client({ extensions: [ext], open })
    try {
      const old = client.connect()
      const rejected = expect(old).rejects.toMatchObject({ code: 'CLOSED' })
      await Promise.resolve()
      client.close()
      const fresh = client.connect()
      expect(fresh).not.toBe(old)
      await Promise.all([rejected, fresh])
      opening.resolve(oldPair.client)
      await Promise.resolve()
      expect(lateClose).toHaveBeenCalledTimes(1)
      expect(client.state).toBe('ready')
      await expect(client.request('demo.echo', {})).resolves.toEqual({})
    } finally {
      client.close()
      server.close()
    }
  })

  it('stops waiting for credentials when the transport closes during setup', async () => {
    const started = deferred<void>()
    const credential = deferred<string>()
    const authenticate = vi.fn<
      NonNullable<ConstructorParameters<typeof Server>[0]['authenticate']>
    >(async () => ({ id: 'user' }))
    const server = new Server({ authenticate })
    const oldPair = pairTo(server)
    const credentials = vi
      .fn<() => Promise<string> | string>(() => 'fresh')
      .mockImplementationOnce(() => {
        started.resolve()
        return credential.promise
      })
    const open = vi
      .fn(async () => pairTo(server).client)
      .mockResolvedValueOnce(oldPair.client)
    const client = new Client({ credentials, open })
    try {
      const old = client.connect()
      const rejected = expect(old).rejects.toMatchObject({ code: 'CLOSED' })
      await started.promise
      oldPair.disconnect()
      await rejected
      await client.connect()
      credential.resolve('stale')
      await Promise.resolve()
      expect(authenticate).toHaveBeenCalledTimes(1)
      expect(authenticate.mock.calls[0]?.[0]).toBe('fresh')
    } finally {
      client.close()
      server.close()
    }
  })

  it('rejects malformed authentication success payloads for explicit and automatic auth', async () => {
    for (const automatic of [false, true]) {
      const wire = wireServer({
        respond: (frame) => ({
          id: frame.id,
          ok: true,
          result: { principal: { id: '' } },
        }),
      })
      const { client } = spyingClient(
        wire.pair,
        automatic ? { credentials: () => 'token' } : {},
      )
      try {
        if (!automatic) await client.connect()
        const result = automatic
          ? client.connect()
          : client.authenticate('token')
        await expect(result).rejects.toMatchObject({ code: 'INVALID_REQUEST' })
        expect(client.state).toBe(automatic ? 'closed' : 'ready')
      } finally {
        client.close()
      }
    }
  })

  it.each([
    ['protocol v2', { protocol: 2 }, 'PROTOCOL_MISMATCH'],
    ['protocol v3', { protocol: 3 }, 'PROTOCOL_MISMATCH'],
    ['missing extensions', { extensions: undefined }, 'PROTOCOL_MISMATCH'],
    ['missing capabilities', { capabilities: undefined }, 'PROTOCOL_MISMATCH'],
    [
      'non-array capability methods',
      { capabilities: { events: [], methods: 'none' } },
      'PROTOCOL_MISMATCH',
    ],
    ['missing heartbeat', { heartbeat: undefined }, 'INVALID_REQUEST'],
  ])('closes on a handshake result with %s', async (_label, patch, code) => {
    const wire = wireServer({
      handshake: (frame) => ({
        id: frame.id,
        ok: true,
        result: { ...baseResult, ...patch },
      }),
    })
    const client = new Client({
      extensions: [ext],
      open: async () => wire.pair.client,
    })
    await expect(client.connect()).rejects.toMatchObject({ code })
    expect(client.state).toBe('closed')
    expect(wire.closed).toHaveLength(1)
  })

  it.each([
    ['missing limits', { limits: undefined }],
    [
      'a zero in-flight limit',
      { limits: { maxInFlightRequests: 0, maxMessageBytes: 1024 } },
    ],
    [
      'a zero heartbeat interval',
      { heartbeat: { intervalMs: 0, timeoutMs: 1000 } },
    ],
    [
      'an over-limit message size',
      { limits: { maxInFlightRequests: 8, maxMessageBytes: 2147483648 } },
    ],
  ])('rejects a handshake result with %s', async (_label, patch) => {
    const wire = wireServer({
      handshake: (frame) => ({
        id: frame.id,
        ok: true,
        result: { ...baseResult, ...patch },
      }),
    })
    const client = new Client({
      extensions: [ext],
      open: async () => wire.pair.client,
    })
    await expect(client.connect()).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    })
    expect(client.state).toBe('closed')
    expect(wire.closed).toHaveLength(1)
  })

  it('offers the documented handshake envelope', async () => {
    const wire = wireServer()
    const { client, sent } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    expect(sent[0]).toEqual({
      id: 'c-1',
      method: 'handshake',
      params: {
        capabilities: {
          events: ['demo.changed'],
          methods: ['demo.echo', 'demo.slow'],
        },
        extensions: { demo: 1 },
        protocol: [1],
      },
    })
    client.close()
  })

  it('exposes fresh empty snapshots when nothing is negotiated', async () => {
    const wire = wireServer({
      handshake: (frame) => ({
        id: frame.id,
        ok: true,
        result: {
          ...baseResult,
          capabilities: { events: [], methods: [] },
          extensions: {},
        },
      }),
    })
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    expect(client.extensionVersions).toEqual({})
    expect(client.supportedMembers).toEqual({ events: [], methods: [] })
    const snapshot = client.supportedMembers
    expect(client.supportedMembers.events).not.toBe(snapshot.events)
    expect(client.supportedMembers.methods).not.toBe(snapshot.methods)
    const capabilities = client.extensionVersions
    expect(client.extensionVersions).not.toBe(capabilities)
    client.close()
  })
})

describe('request boundaries', () => {
  it('settles only once when send throws after synchronously delivering a response', async () => {
    const wire = wireServer({
      handshake: (frame) => ({
        id: frame.id,
        ok: true,
        result: {
          ...baseResult,
          limits: { ...baseResult.limits, maxInFlightRequests: 1 },
        },
      }),
      respond: (frame) => ({ id: frame.id, ok: true, result: frame.params }),
    })
    const client = new Client({
      extensions: [ext],
      open: async () => ({
        ...wire.pair.client,
        send(text) {
          const frame = JSON.parse(text)
          if (frame.params?.fail) throw new Error('not sent')
          wire.pair.client.send(text)
          if (frame.method === 'demo.echo') throw new Error('already delivered')
        },
      }),
    })
    try {
      await client.connect()
      await expect(client.request('demo.echo', { fail: true })).rejects.toThrow(
        'not sent',
      )
      await expect(
        Promise.all([
          client.request('demo.echo', { one: true }),
          client.request('demo.echo', { two: true }),
        ]),
      ).resolves.toEqual([{ one: true }, { two: true }])
    } finally {
      client.close()
    }
  })
  it('rejects unknown methods without touching the transport', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    const pair = pairTo(server)
    const { client, sent } = spyingClient(pair, { extensions: [ext] })
    await client.connect()
    await expect(client.request('ghost.echo', {})).rejects.toMatchObject({
      code: 'METHOD_NOT_FOUND',
    })
    expect(sent).toHaveLength(1)
    client.close()
    server.close()
  })

  it('rejects locally when the method was not negotiated', async () => {
    const wire = wireServer({
      handshake: (frame) => ({
        id: frame.id,
        ok: true,
        result: {
          ...baseResult,
          capabilities: { events: [], methods: [] },
          extensions: {},
        },
      }),
    })
    const { client, sent } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    await expect(client.request('demo.echo', {})).rejects.toMatchObject({
      code: 'METHOD_NOT_FOUND',
    })
    expect(sent).toHaveLength(1)
    client.close()
  })

  it('rejects invalid params before sending', async () => {
    const wire = wireServer()
    const { client, sent } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    await expect(client.request('demo.echo', null)).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    })
    expect(sent).toHaveLength(1)
    client.close()
  })

  it('rejects invalid result payloads with a protocol error', async () => {
    const wire = wireServer({
      respond: (frame) => ({ id: frame.id, ok: true, result: 42 }),
    })
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    await expect(client.request('demo.echo', {})).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
      message: 'Invalid response payload',
    })
    client.close()
  })

  it('rejects pre-aborted requests and invalid timeouts', async () => {
    const wire = wireServer()
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    const controller = new AbortController()
    controller.abort()
    await expect(
      client.request('demo.echo', {}, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    await expect(
      client.request('demo.echo', {}, { timeoutMs: 0 }),
    ).rejects.toThrow(RangeError)
    client.close()
  })

  it('fails oversized requests under the negotiated and local limits', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxMessageBytes: 512 },
    })
    server.registerExtension(ext, baseHandlers)
    const negotiated = pairTo(server)
    const first = spyingClient(negotiated, { extensions: [ext] })
    await first.client.connect()
    await expect(
      first.client.request('demo.echo', { pad: 'x'.repeat(1000) }),
    ).rejects.toMatchObject({ code: 'MESSAGE_TOO_LARGE' })
    await expect(
      first.client.request('demo.echo', { pad: 'x'.repeat(1000) }),
    ).rejects.toBeInstanceOf(ClientError)
    expect(first.sent).toHaveLength(1)
    first.client.close()
    server.close()

    const localServer = new Server({ allowUnauthenticated: true })
    localServer.registerExtension(ext, baseHandlers)
    const local = pairTo(localServer)
    const second = spyingClient(local, {
      extensions: [ext],
      maxMessageBytes: 300,
    })
    await second.client.connect()
    await expect(
      second.client.request('demo.echo', { pad: 'x'.repeat(1000) }),
    ).rejects.toMatchObject({ code: 'MESSAGE_TOO_LARGE' })
    expect(second.sent).toHaveLength(1)
    second.client.close()
    localServer.close()
  })

  it('rejects queued requests when the local window overflows', async () => {
    const started = deferred<void>()
    const held = deferred<object>()
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxInFlightRequests: 1 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (value: unknown) => value,
      'demo.slow': async () => {
        started.resolve()
        return held.promise
      },
    })
    const pair = pairTo(server)
    const { client } = spyingClient(pair, {
      extensions: [ext],
      queueCapacity: 1,
    })
    await client.connect()
    const first = client.request('demo.slow', {})
    await started.promise
    const second = client.request('demo.echo', { slot: 2 })
    const overflow = await client
      .request('demo.echo', { slot: 3 })
      .catch((error: unknown) => error)
    expect(overflow).toBeInstanceOf(ClientError)
    expect(overflow).toMatchObject({ code: 'CLIENT_OVERLOADED' })
    held.resolve({})
    await first
    await expect(second).resolves.toEqual({ slot: 2 })
    client.close()
    server.close()
  })

  it('times out, cancels remotely and ignores the late response', async () => {
    vi.useFakeTimers()
    const started = deferred<void>()
    const held = deferred<object>()
    let handlerSignal: AbortSignal | undefined
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (value: unknown) => value,
      'demo.slow': async (_value: unknown, context) => {
        handlerSignal = context.signal
        started.resolve()
        return held.promise
      },
    })
    const pair = pairTo(server)
    const { client } = spyingClient(pair, {
      extensions: [ext],
      requestTimeoutMs: 10,
    })
    await client.connect()
    const pending = client.request('demo.slow', {})
    await started.promise
    const timedOut = expect(pending).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    })
    await vi.advanceTimersByTimeAsync(10)
    await timedOut
    expect(handlerSignal?.aborted).toBe(true)
    held.resolve({})
    await vi.advanceTimersByTimeAsync(0)
    expect(client.state).toBe('ready')
    await expect(client.request('demo.echo', { after: true })).resolves.toEqual(
      { after: true },
    )
    client.close()
    server.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('multiplexes concurrent requests by id', async () => {
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxInFlightRequests: 64, maxMethodInFlightRequests: 64 },
    })
    server.registerExtension(ext, baseHandlers)
    const pair = pairTo(server)
    const { client } = spyingClient(pair, { extensions: [ext] })
    await client.connect()
    const rounds = Array.from({ length: 25 }, (_, i) => i)
    const settled = await Promise.all(
      rounds.map((index) => client.request('demo.echo', { index })),
    )
    expect(settled).toEqual(rounds.map((index) => ({ index })))
    client.close()
    server.close()
  })

  it('ignores responses for unknown ids', async () => {
    const wire = wireServer()
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    wire.pair.server.send(JSON.stringify({ id: 'ghost', ok: true, result: 1 }))
    expect(client.state).toBe('ready')
    client.close()
  })

  it('replies pong with the echoed timestamp', async () => {
    const wire = wireServer()
    const { client, sent } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    wire.pair.server.send(JSON.stringify({ ctl: 'ping', t: 42 }))
    expect(sent.find((frame) => frame.ctl === 'pong')).toEqual({
      ctl: 'pong',
      t: 42,
    })
    client.close()
  })
})

describe('event boundaries', () => {
  it('throws for events outside the registered contract', () => {
    const client = new Client({ extensions: [ext], open: unusedOpen })
    expect(() => client.onEvent('ghost.changed', () => {})).toThrow(
      ProtocolError,
    )
    expect(() => client.onEvent('demo', () => {})).toThrow(ProtocolError)
    client.close()
  })

  it('filters, validates, dedupes and unsubscribes event delivery', async () => {
    const wire = wireServer()
    const diagnostics = vi.fn()
    const { client } = spyingClient(wire.pair, {
      diagnostics,
      extensions: [ext],
    })
    const received: unknown[] = []
    const double = vi.fn()
    client.onEvent('demo.changed', (params: unknown) => received.push(params))
    client.onEvent('demo.changed', double)
    client.onEvent('demo.changed', double)
    await client.connect()
    wire.pair.server.send(
      JSON.stringify({ event: 'ghost.changed', params: {} }),
    )
    wire.pair.server.send(
      JSON.stringify({ event: 'demo.changed', params: null }),
    )
    expect(received).toEqual([])
    expect(double).not.toHaveBeenCalled()
    expect(diagnostics).toHaveBeenCalledWith('invalid event', expect.anything())
    wire.pair.server.send(
      JSON.stringify({ event: 'demo.changed', params: { value: 1 } }),
    )
    expect(received).toEqual([{ value: 1 }])
    expect(double).toHaveBeenCalledTimes(1)
    wire.pair.server.send(
      JSON.stringify({ event: 'demo.changed', params: { value: 2 } }),
    )
    expect(double).toHaveBeenCalledTimes(2)
    client.close()
  })

  it('ignores events delivered before readiness', async () => {
    const wire = wireServer({
      handshake: (frame) => {
        wire.pair.server.send(
          JSON.stringify({ event: 'demo.changed', params: { early: true } }),
        )
        return { id: frame.id, ok: true, result: baseResult }
      },
    })
    const received: unknown[] = []
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    client.onEvent('demo.changed', (params: unknown) => received.push(params))
    await client.connect()
    expect(received).toEqual([])
    wire.pair.server.send(
      JSON.stringify({ event: 'demo.changed', params: { late: true } }),
    )
    expect(received).toEqual([{ late: true }])
    client.close()
  })
})

describe('transport failures', () => {
  it('closes on invalid inbound JSON', async () => {
    const wire = wireServer()
    const { client } = spyingClient(wire.pair, { extensions: [ext] })
    await client.connect()
    wire.pair.server.send('{oops')
    expect(client.state).toBe('closed')
  })
})

describe('reconnect and send window', () => {
  it('shares a scheduled attempt, permits explicit retry, and rejects waiters on close', async () => {
    vi.useFakeTimers()
    const open = vi.fn(async () => {
      throw new Error('offline')
    })
    const client = new Client({
      autoReconnect: true,
      open,
      reconnectDelayMs: 50,
    })
    try {
      await expect(client.connect()).rejects.toThrow('offline')
      const scheduled = client.connect({ respectBackoff: true })
      expect(client.connect({ respectBackoff: true })).toBe(scheduled)
      const failed = expect(scheduled).rejects.toThrow('offline')
      await vi.advanceTimersByTimeAsync(49)
      expect(open).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      await failed
      expect(open).toHaveBeenCalledTimes(2)
      const joined = expect(
        client.connect({ respectBackoff: true }),
      ).rejects.toThrow('offline')
      await expect(client.connect()).rejects.toThrow('offline')
      await joined
      expect(open).toHaveBeenCalledTimes(3)
      const closed = expect(
        client.connect({ respectBackoff: true }),
      ).rejects.toMatchObject({ code: 'CLOSED' })
      client.close()
      await closed
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      client.close()
    }
  })

  it('stops automatic retries on an explicitly non-retryable preparation error', async () => {
    vi.useFakeTimers()
    const server = new Server({ allowUnauthenticated: true })
    const open = vi.fn(async () => {
      const link = createLoopbackPair()
      server.acceptConnection(link.server)
      return link.client
    })
    const prepareSession = vi
      .fn()
      .mockRejectedValueOnce(
        new ProtocolError('PROTOCOL_MISMATCH', 'unsupported', undefined, false),
      )
    const client = new Client({ autoReconnect: true, open, prepareSession })
    try {
      await expect(client.connect()).rejects.toMatchObject({
        code: 'PROTOCOL_MISMATCH',
        retryable: false,
      })
      expect(client.state).toBe('closed')
      await vi.advanceTimersByTimeAsync(60_000)
      expect(open).toHaveBeenCalledOnce()
      await client.connect()
      expect(client.state).toBe('ready')
    } finally {
      client.close()
      server.close()
    }
  })

  it('renegotiates the send window after a reconnect', async () => {
    vi.useFakeTimers()
    const helds: Array<ReturnType<typeof deferred<object>>> = []
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxInFlightRequests: 4, maxMethodInFlightRequests: 4 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (value: unknown) => value,
      'demo.slow': async () => {
        const gate = deferred<object>()
        helds.push(gate)
        return gate.promise
      },
    })
    let current: ReturnType<typeof createLoopbackPair> | undefined
    const client = new Client({
      autoReconnect: true,
      extensions: [ext],
      open: async () => {
        current = createLoopbackPair()
        server.acceptConnection(current.server)
        return current.client
      },
      reconnectDelayMs: 5,
    })
    await client.connect()
    current?.disconnect()
    expect(client.state).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(5)
    expect(client.state).toBe('ready')
    const first = client.request('demo.slow', {})
    const second = client.request('demo.slow', {})
    const third = client.request('demo.slow', {})
    await vi.advanceTimersByTimeAsync(1)
    expect(helds.length).toBe(3)
    helds.forEach((gate) => gate.resolve({}))
    await Promise.all([first, second, third])
    client.close()
    server.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('resets the backoff after each successful reconnect', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const opens: number[] = []
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, baseHandlers)
    let current: ReturnType<typeof createLoopbackPair> | undefined
    const client = new Client({
      autoReconnect: true,
      extensions: [ext],
      maxReconnectDelayMs: 12,
      open: async () => {
        opens.push(Date.now())
        current = createLoopbackPair()
        server.acceptConnection(current.server)
        return current.client
      },
      reconnectDelayMs: 5,
    })
    await client.connect()
    expect(opens).toEqual([0])
    current?.disconnect()
    await vi.advanceTimersByTimeAsync(4)
    expect(client.state).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(1)
    expect(client.state).toBe('ready')
    current?.disconnect()
    await vi.advanceTimersByTimeAsync(4)
    expect(client.state).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(1)
    expect(client.state).toBe('ready')
    expect(opens).toEqual([0, 5, 10])
    client.close()
    server.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('fails pending requests when the server closes', async () => {
    const started = deferred<void>()
    const held = deferred<object>()
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (value: unknown) => value,
      'demo.slow': async () => {
        started.resolve()
        return held.promise
      },
    })
    const client = new Client({
      extensions: [ext],
      open: async () => pairTo(server).client,
    })
    await client.connect()
    const pending = client.request('demo.slow', {})
    await started.promise
    const expectation = expect(pending).rejects.toMatchObject({
      code: 'CLOSED',
    })
    const instance = expect(pending).rejects.toBeInstanceOf(ClientError)
    server.close()
    await expectation
    await instance
    expect(client.state).toBe('closed')
    expect(client.extensionVersions).toEqual({})
    held.resolve({})
  })

  it('keeps the session alive by answering server pings', async () => {
    vi.useFakeTimers()
    const server = new Server({
      allowUnauthenticated: true,
      heartbeat: { intervalMs: 10, timeoutMs: 20 },
    })
    server.registerExtension(ext, baseHandlers)
    const pair = pairTo(server)
    const { client } = spyingClient(pair, { extensions: [ext] })
    await client.connect()
    await vi.advanceTimersByTimeAsync(400)
    expect(client.state).toBe('ready')
    expect(server.connectionCount).toBe(1)
    client.close()
    server.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})
