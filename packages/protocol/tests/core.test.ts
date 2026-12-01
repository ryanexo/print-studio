import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ExtensionContract } from '../src/protocol/contract'

import { Client } from '../src/client/client'
import { jsonPayload } from '../src/protocol/contract'
import { isRecord } from '../src/protocol/decode'
import { ProtocolError } from '../src/protocol/errors'
import { Server } from '../src/server/server'
import { createLoopbackPair } from '../src/transport/loopback'

const record = (value: unknown) => {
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
      access: 'authenticated',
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

afterEach(() => {
  vi.useRealTimers()
})

function setup() {
  const server = new Server({
    authenticate: async (value) => {
      if (value !== 'secret') throw new Error('denied')
      return { id: 'user-1' }
    },
  })
  const client = new Client({
    credentials: () => 'secret',
    extensions: [ext],
    open: async () => {
      const pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    },
  })
  return { client, server }
}

describe('authenticated connection count notifications', () => {
  it('does not notify for rejected authentication or an unauthenticated close', async () => {
    const onAuthenticatedConnectionCountChanged = vi.fn()
    const server = new Server({
      authenticate: async () => {
        throw new Error('denied')
      },
      onAuthenticatedConnectionCountChanged,
    })
    const client = new Client({
      credentials: () => 'invalid',
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
    })
    try {
      await expect(client.connect()).rejects.toBeDefined()
      client.close()
      expect(onAuthenticatedConnectionCountChanged).not.toHaveBeenCalled()
    } finally {
      client.close()
      server.close()
    }
  })

  it('notifies once for each authenticated connection during server shutdown', async () => {
    const onAuthenticatedConnectionCountChanged = vi.fn()
    const server = new Server({
      allowUnauthenticated: true,
      onAuthenticatedConnectionCountChanged,
    })
    function open(): Promise<ReturnType<typeof createLoopbackPair>['client']> {
      const pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return Promise.resolve(pair.client)
    }
    const first = new Client({ open })
    const second = new Client({ open })
    try {
      await Promise.all([first.connect(), second.connect()])
      server.close()
      server.close()
      expect(onAuthenticatedConnectionCountChanged.mock.calls).toEqual([
        [1],
        [2],
        [1],
        [0],
      ])
      expect(server.authenticatedConnectionCount).toBe(0)
    } finally {
      first.close()
      second.close()
      server.close()
    }
  })

  it.each([true, false])(
    'reports authentication and closure with authentication=%s',
    async (requiresAuth) => {
      const counts: number[] = []
      const diagnostics = vi.fn()
      const server = new Server({
        allowUnauthenticated: !requiresAuth,
        authenticate: requiresAuth ? async () => ({ id: 'user' }) : undefined,
        diagnostics,
        onAuthenticatedConnectionCountChanged(count) {
          counts.push(count)
          if (count === 1) throw new Error('observer failure')
        },
      })
      const client = new Client({
        credentials: requiresAuth ? () => 'secret' : undefined,
        open: async () => {
          const pair = createLoopbackPair()
          server.acceptConnection(pair.server)
          return pair.client
        },
      })
      try {
        await client.connect()
        expect(counts).toEqual([1])
        expect(server.authenticatedConnectionCount).toBe(1)
        expect(diagnostics).toHaveBeenCalledOnce()
        client.close()
        await vi.waitFor(() => expect(counts).toEqual([1, 0]))
        expect(server.authenticatedConnectionCount).toBe(0)
      } finally {
        client.close()
        server.close()
      }
    },
  )
})

describe('registered protocol extensions', () => {
  it('removes a cancelled request from the local send queue', async () => {
    const held = Promise.withResolvers<Record<string, never>>()
    const started = Promise.withResolvers<void>()
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxInFlightRequests: 1 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (value) => value,
      'demo.slow': async () => {
        started.resolve()
        return held.promise
      },
    })
    const client = new Client({
      extensions: [ext],
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
      queueCapacity: 1,
    })
    try {
      await client.connect()
      const first = client.request('demo.slow', {})
      await started.promise
      const controller = new AbortController()
      const cancelled = client.request(
        'demo.echo',
        {},
        { signal: controller.signal },
      )
      controller.abort()
      await expect(cancelled).rejects.toMatchObject({
        code: 'REQUEST_CANCELLED',
      })
      const next = client.request('demo.echo', { accepted: true })
      held.resolve({})
      await first
      await expect(next).resolves.toEqual({ accepted: true })
    } finally {
      held.resolve({})
      client.close()
      server.close()
    }
  })

  it.each([true, false, undefined])(
    'delivers retryable=%s with the remote error',
    async (retryable) => {
      const { client, server } = setup()
      server.registerExtension(ext, {
        'demo.echo': () => {
          throw new ProtocolError('HOST_BUSY', 'busy', 42, retryable)
        },
        'demo.slow': async () => ({}),
      })
      try {
        await client.connect()
        await expect(client.request('demo.echo', {})).rejects.toMatchObject({
          code: 'HOST_BUSY',
          retryable,
          retryAfterMs: 42,
        })
      } finally {
        client.close()
        server.close()
      }
    },
  )

  it('negotiates, validates and dispatches to host and emits events', async () => {
    const { client, server } = setup()
    server.registerExtension(ext, {
      'demo.echo': async (params, context) => {
        context.emit('demo.changed', {
          principal: context.session.principal?.id,
        })
        return params
      },
      'demo.slow': async () => ({}),
    })
    const events: unknown[] = []
    client.onEvent('demo.changed', (event) => events.push(event))
    await client.connect()
    expect(client.extensionVersions).toEqual({ demo: 1 })
    expect(client.supportedMembers.methods).toContain('demo.echo')
    expect(await client.request('demo.echo', { value: 1 })).toEqual({
      value: 1,
    })
    expect(events).toEqual([{ principal: 'user-1' }])
    await expect(client.request('demo.echo', null)).rejects.toMatchObject({
      code: 'INVALID_PARAMS',
    })
    client.close()
    server.close()
  })

  it('allows explicit authentication after a negotiated host pairing step', async () => {
    const server = new Server({
      authenticate: async (credential) => {
        if (credential !== 'approved') throw new Error('denied')
        return { id: 'paired' }
      },
    })
    const pairing: ExtensionContract = {
      events: {},
      id: 'pairing',
      methods: {
        'pairing.request': {
          access: 'negotiated',
          params: jsonPayload(record),
          result: jsonPayload(record),
        },
      },
      version: 1,
    }
    server.registerExtension(pairing, {
      'pairing.request': async () => ({ credential: 'approved' }),
    })
    server.registerExtension(ext, {
      'demo.echo': async (value) => value,
      'demo.slow': async () => ({}),
    })
    const client = new Client({
      extensions: [pairing, ext],
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
    })
    await client.connect()
    await expect(client.request('demo.echo', {})).rejects.toMatchObject({
      code: 'AUTHENTICATION_REQUIRED',
    })
    const pair = await client.request<{ credential: string }>(
      'pairing.request',
      {},
    )
    await expect(client.authenticate(pair.credential)).resolves.toMatchObject({
      principal: { id: 'paired' },
    })
    expect(await client.request('demo.echo', { paired: true })).toEqual({
      paired: true,
    })
    client.close()
    server.close()
  })

  it('does not expose unnegotiated or unauthorized methods', async () => {
    const server = new Server({
      authenticate: async () => ({ id: 'user' }),
    })
    server.registerExtension(ext, {
      'demo.echo': async (v) => v,
      'demo.slow': async () => ({}),
    })
    const open = async () => {
      const pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    }
    const unauthenticated = new Client({ extensions: [ext], open })
    await unauthenticated.connect()
    await expect(
      unauthenticated.request('demo.echo', {}),
    ).rejects.toMatchObject({ code: 'AUTHENTICATION_REQUIRED' })
    const incompatible = new Client({
      extensions: [{ ...ext, version: 2 }],
      open,
    })
    await incompatible.connect()
    await expect(incompatible.request('demo.echo', {})).rejects.toMatchObject({
      code: 'METHOD_NOT_FOUND',
    })
    unauthenticated.close()
    incompatible.close()
    server.close()
  })

  it('keeps a global slot while an aborted host handler is still running', async () => {
    const started = Promise.withResolvers<AbortSignal>()
    const released = Promise.withResolvers<void>()
    const held = Promise.withResolvers<object>()
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxGlobalInFlightRequests: 1 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (v) => v,
      'demo.slow': async (_value, context) => {
        started.resolve(context.signal)
        return held.promise
      },
    })
    const open = async () => {
      const pair = createLoopbackPair()
      server.acceptConnection({
        ...pair.server,
        send(text) {
          pair.server.send(text)
          if (JSON.parse(text).error?.code === 'REQUEST_CANCELLED')
            released.resolve()
        },
      })
      return pair.client
    }
    const one = new Client({ extensions: [ext], open })
    const two = new Client({ extensions: [ext], open })
    await one.connect()
    await two.connect()
    const controller = new AbortController()
    const pending = one.request('demo.slow', {}, { signal: controller.signal })
    const signal = await started.promise
    controller.abort()
    expect(signal.aborted).toBe(true)
    await expect(pending).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    await expect(two.request('demo.echo', {})).rejects.toMatchObject({
      code: 'SERVER_BUSY',
    })
    held.resolve({})
    await released.promise
    expect(await two.request('demo.echo', { ok: true })).toEqual({ ok: true })
    one.close()
    two.close()
    server.close()
  })

  it('isolates a saturated method while other methods and new handshakes work', async () => {
    const started = Promise.withResolvers<void>()
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxGlobalInFlightRequests: 4, maxMethodInFlightRequests: 1 },
    })
    server.registerExtension(ext, {
      'demo.echo': async (v) => v,
      'demo.slow': async () => {
        started.resolve()
        return new Promise(() => {})
      },
    })
    const open = async () => {
      const pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    }
    const a = new Client({ extensions: [ext], open })
    const b = new Client({ extensions: [ext], open })
    await a.connect()
    const pending = a.request('demo.slow', {})
    await started.promise
    await b.connect()
    expect(await b.request('demo.echo', { ok: true })).toEqual({ ok: true })
    await expect(b.request('demo.slow', {})).rejects.toMatchObject({
      code: 'SERVER_BUSY',
    })
    a.close()
    await expect(pending).rejects.toMatchObject({ code: 'CLOSED' })
    b.close()
    server.close()
  })

  it('delivers a host-published event after the request has completed', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (value) => value,
      'demo.slow': async () => ({}),
    })
    let connection: ReturnType<Server['acceptConnection']>
    const client = new Client({
      diagnostics: () => {
        throw new Error('diagnostics failed')
      },
      extensions: [ext],
      open: async () => {
        const pair = createLoopbackPair()
        connection = server.acceptConnection(pair.server)
        return pair.client
      },
    })
    const received: unknown[] = []
    client.onEvent('demo.changed', () => {
      throw new Error('listener failed')
    })
    client.onEvent('demo.changed', (value) => received.push(value))
    await client.connect()
    connection?.emit('demo.changed', { value: 7 })
    expect(received).toEqual([{ value: 7 }])
    server.disconnectPrincipal('local')
    expect(client.state).toBe('closed')
    expect(() => connection?.emit('demo.changed', {})).toThrow()
    client.close()
    server.close()
  })

  it('negotiates the supported method subset', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const subset: ExtensionContract = {
      ...ext,
      events: {},
      methods: { 'demo.echo': ext.methods['demo.echo'] },
    }
    server.registerExtension(subset, { 'demo.echo': async (value) => value })
    const client = new Client({
      extensions: [ext],
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
    })
    await client.connect()
    expect(await client.request('demo.echo', { ok: true })).toEqual({
      ok: true,
    })
    await expect(client.request('demo.slow', {})).rejects.toMatchObject({
      code: 'METHOD_NOT_FOUND',
    })
    client.close()
    server.close()
  })

  it('reconnects without replaying an interrupted request', async () => {
    vi.useFakeTimers()
    const started = Promise.withResolvers<void>()
    let executions = 0
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (value) => value,
      'demo.slow': async () => {
        executions++
        started.resolve()
        return new Promise(() => {})
      },
    })
    let current: ReturnType<typeof createLoopbackPair> | undefined
    const client = new Client({
      autoReconnect: true,
      extensions: [ext],
      maxReconnectDelayMs: 10,
      open: async () => {
        current = createLoopbackPair()
        server.acceptConnection(current.server)
        return current.client
      },
      reconnectDelayMs: 5,
    })
    await client.connect()
    const pending = client.request('demo.slow', {})
    await started.promise
    current?.disconnect()
    await expect(pending).rejects.toMatchObject({ code: 'CLOSED' })
    await vi.advanceTimersByTimeAsync(5)
    expect(client.state).toBe('ready')
    expect(executions).toBe(1)
    expect(await client.request('demo.echo', { reconnected: true })).toEqual({
      reconnected: true,
    })
    client.close()
    server.close()
  })

  it('closes a connection that reports repeated request identifiers', async () => {
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (v) => v,
      'demo.slow': async () => new Promise(() => {}),
    })
    const pair = createLoopbackPair()
    server.acceptConnection(pair.server)
    let closed = false
    pair.client.subscribe({
      close: () => {
        closed = true
      },
      message: () => {},
    })
    pair.client.send(
      JSON.stringify({
        id: 'hs',
        method: 'handshake',
        params: {
          capabilities: { events: [], methods: ['demo.slow'] },
          extensions: { demo: 1 },
          protocol: [1],
        },
      }),
    )
    pair.client.send(
      JSON.stringify({ id: 'duplicate', method: 'demo.slow', params: {} }),
    )
    pair.client.send(
      JSON.stringify({ id: 'duplicate', method: 'demo.slow', params: {} }),
    )
    expect(closed).toBe(true)
    server.close()
  })

  it('times out an opener that ignores abort', async () => {
    const client = new Client({
      connectTimeoutMs: 10,
      open: async () => new Promise(() => {}),
    })
    await expect(client.connect()).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    })
    expect(client.state).toBe('closed')
    client.close()
  })

  it('does not become ready if credentials complete after connect timeout', async () => {
    const server = new Server({
      authenticate: async () => ({ id: 'user' }),
    })
    let credentials: ((value: unknown) => void) | undefined
    const client = new Client({
      connectTimeoutMs: 10,
      credentials: () =>
        new Promise((resolve) => {
          credentials = resolve
        }),
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
    })
    const connecting = client.connect()
    await expect(connecting).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
    credentials?.('late')
    expect(client.state).toBe('closed')
    client.close()
    server.close()
  })

  it('does not allow extension registration after the first connection', () => {
    const server = new Server({ allowUnauthenticated: true })
    const pair = createLoopbackPair()
    server.acceptConnection(pair.server)
    pair.disconnect()
    expect(() =>
      server.registerExtension(ext, {
        'demo.echo': async (v) => v,
        'demo.slow': async () => ({}),
      }),
    ).toThrow()
    server.close()
  })

  it('rejects duplicate contracts and requires explicit authentication policy', () => {
    expect(() => new Server({})).toThrow()
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(ext, {
      'demo.echo': async (v) => v,
      'demo.slow': async () => ({}),
    })
    expect(() => server.registerExtension(ext, {})).toThrow()
    server.close()
    expect(new ProtocolError('custom.code').code).toBe('custom.code')
  })
})
