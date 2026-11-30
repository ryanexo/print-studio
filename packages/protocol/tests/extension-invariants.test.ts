import { describe, expect, it, vi } from 'vitest'

import type { ExtensionContract, PayloadCodec } from '../src/index'

import {
  Client,
  createLoopbackPair,
  identityDecoder,
  jsonPayload,
  PROTOCOL_VERSION,
  Server,
} from '../src/index'

const identity = jsonPayload(identityDecoder)

function extension(codec: PayloadCodec = identity) {
  return {
    events: { 'demo.changed': { access: 'negotiated', params: codec } },
    id: 'demo',
    methods: {
      'demo.echo': { access: 'negotiated', params: codec, result: codec },
    },
    version: 1,
  } satisfies ExtensionContract
}

describe('extension invariants', () => {
  it('encodes and decodes each request, result and event once', async () => {
    const decode = vi.fn((value: unknown) => {
      if (typeof value !== 'string') throw new RangeError('Expected string')
      return Number(value)
    })
    const encode = vi.fn((value: unknown) => {
      if (typeof value !== 'number') throw new RangeError('Expected number')
      return String(value)
    })
    const contract = extension({ decode, encode })
    const pair = createLoopbackPair()
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(contract, {
      'demo.echo': (value, context) => {
        expect(value).toBe(42)
        context.emit('demo.changed', value + 1)
        return value + 2
      },
    })
    server.acceptConnection(pair.server)
    const client = new Client({
      extensions: [contract],
      open: async () => pair.client,
    })
    const listener = vi.fn()
    try {
      client.onEvent('demo.changed', listener)
      await client.connect()
      await expect(client.request('demo.echo', 42)).resolves.toBe(44)
      expect(listener).toHaveBeenCalledExactlyOnceWith(43)
      expect(encode.mock.calls).toEqual([[42], [43], [44]])
      expect(decode.mock.calls).toEqual([['42'], ['43'], ['44']])
    } finally {
      client.close()
      server.close()
    }
  })

  it('keeps registered snapshots independent of their sources', async () => {
    const codec = { ...identity }
    const contract = extension(codec)
    const handlers = { 'demo.echo': () => 'registered' }
    const pair = createLoopbackPair()
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(contract, handlers)
    server.acceptConnection(pair.server)
    const client = new Client({
      extensions: [contract],
      open: async () => pair.client,
    })
    try {
      contract.version++
      codec.encode = () => {
        throw new Error('mutated codec')
      }
      handlers['demo.echo'] = () => 'mutated handler'
      const registered = server.findExtension('demo')
      if (!registered) throw new Error('Missing registered extension')
      expect(Object.isFrozen(registered)).toBe(true)
      expect(Reflect.set(registered, 'handlers', handlers)).toBe(false)
      await client.connect()
      expect(client.extensionVersions).toEqual({ demo: 1 })
      await expect(client.request('demo.echo', null)).resolves.toBe(
        'registered',
      )
    } finally {
      client.close()
      server.close()
    }
  })

  it('does not advertise or deliver capabilities for an unmatched version', async () => {
    const pair = createLoopbackPair()
    pair.server.subscribe({
      close() {},
      message(text) {
        pair.server.send(
          JSON.stringify({
            id: JSON.parse(text).id,
            ok: true,
            result: {
              capabilities: {
                events: ['demo.changed'],
                methods: ['demo.echo'],
              },
              extensions: { demo: 2 },
              heartbeat: { intervalMs: 1000, timeoutMs: 1000 },
              limits: { maxInFlightRequests: 1, maxMessageBytes: 65536 },
              protocol: PROTOCOL_VERSION,
            },
          }),
        )
      },
    })
    const client = new Client({
      extensions: [extension()],
      open: async () => pair.client,
    })
    const listener = vi.fn()
    try {
      client.onEvent('demo.changed', listener)
      await client.connect()
      expect(client.extensionVersions).toEqual({})
      expect(client.supportedMembers).toEqual({ events: [], methods: [] })
      await expect(client.request('demo.echo', null)).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      pair.server.send(JSON.stringify({ event: 'demo.changed', params: null }))
      expect(listener).not.toHaveBeenCalled()
    } finally {
      client.close()
    }
  })
})
