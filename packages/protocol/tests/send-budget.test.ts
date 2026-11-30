import { describe, expect, it, vi } from 'vitest'

import type { ExtensionContract, TextTransport } from '../src/index'

import {
  Client,
  createLoopbackPair,
  identityDecoder,
  jsonPayload,
  Server,
} from '../src/index'
import { deferred } from './deferred'

const payload = jsonPayload(identityDecoder)
const contract = {
  events: { 'demo.notice': { access: 'negotiated', params: payload } },
  id: 'demo',
  methods: {
    'demo.echo': { access: 'negotiated', params: payload, result: payload },
  },
  version: 1,
} satisfies ExtensionContract

const maxSendBufferBytes = 512
const overflow = { kind: 'policy', message: 'send buffer limit' }

function observe(transport: TextTransport) {
  const wrapped = {
    ...transport,
    bufferedBytes: vi.fn(() => 0),
    close: vi.fn(transport.close),
    send: vi.fn(transport.send),
  }
  return wrapped
}

function setup(handler = (value: unknown): unknown => value) {
  const pair = createLoopbackPair()
  const clientTransport = observe(pair.client)
  const serverTransport = observe(pair.server)
  const server = new Server({
    allowUnauthenticated: true,
    limits: { maxSendBufferBytes },
  })
  server.registerExtension(contract, { 'demo.echo': handler })
  const connection = server.acceptConnection(serverTransport)
  if (!connection) throw new Error('Missing connection')
  const client = new Client({
    extensions: [contract],
    maxSendBufferBytes,
    open: async () => clientTransport,
  })
  return { client, clientTransport, connection, server, serverTransport }
}

describe('runtime send buffer budget', () => {
  it('validates the client limit at construction', () => {
    for (const limit of [0, 1.5, Infinity, 2147483648]) {
      expect(
        () =>
          new Client({
            maxSendBufferBytes: limit,
            open: async () => createLoopbackPair().client,
          }),
      ).toThrow(RangeError)
    }
  })

  it('enforces the client limit against serialized UTF-8 bytes, including backlog', async () => {
    const { client, clientTransport, server } = setup()
    try {
      await client.connect()
      const request = { id: 'c-2', method: 'demo.echo', params: '中🙂' }
      const remaining = Buffer.byteLength(JSON.stringify(request))
      clientTransport.bufferedBytes.mockReturnValue(
        maxSendBufferBytes - remaining,
      )
      await expect(
        client.request(request.method, request.params),
      ).resolves.toBe(request.params)
      expect(clientTransport.send).toHaveBeenLastCalledWith(
        JSON.stringify(request),
      )

      clientTransport.send.mockClear()
      clientTransport.bufferedBytes.mockReturnValue(
        maxSendBufferBytes - remaining + 1,
      )
      await expect(
        client.request(request.method, request.params),
      ).rejects.toMatchObject({ code: 'CLOSED' })
      expect(clientTransport.send).not.toHaveBeenCalled()
      expect(clientTransport.close).toHaveBeenCalledExactlyOnceWith(overflow)
      expect(client.state).toBe('closed')
    } finally {
      client.close()
      server.close()
    }
  })

  it.each(['handshake', 'response', 'error', 'event', 'pong'])(
    'enforces the server budget on %s',
    async (frame) => {
      const { client, clientTransport, connection, server, serverTransport } =
        setup((value) => {
          if (frame === 'error') throw new Error('handler failure')
          return value
        })
      try {
        if (frame !== 'handshake') await client.connect()
        serverTransport.send.mockClear()
        serverTransport.bufferedBytes.mockReturnValue(maxSendBufferBytes)
        if (frame === 'handshake')
          await expect(client.connect()).rejects.toMatchObject({
            code: 'CLOSED',
          })
        else if (frame === 'response' || frame === 'error') {
          await expect(
            client.request('demo.echo', '中🙂'),
          ).rejects.toMatchObject({ code: 'CLOSED' })
        } else if (frame === 'event') {
          expect(() => connection.emit('demo.notice', '中🙂')).toThrow(
            'send buffer limit',
          )
        } else clientTransport.send(JSON.stringify({ ctl: 'ping' }))
        expect(serverTransport.send).not.toHaveBeenCalled()
        expect(serverTransport.close).toHaveBeenCalledExactlyOnceWith(overflow)
        expect(server.connectionCount).toBe(0)
      } finally {
        client.close()
        server.close()
      }
    },
  )

  it('applies the client budget even to pong and cancel control frames', async () => {
    const pending = deferred<unknown>()
    const started = deferred<void>()
    const first = setup(() => {
      started.resolve()
      return pending.promise
    })
    const second = setup()
    try {
      await first.client.connect()
      const controller = new AbortController()
      const request = first.client.request('demo.echo', null, {
        signal: controller.signal,
      })
      const cancelled = expect(request).rejects.toMatchObject({
        code: 'REQUEST_CANCELLED',
      })
      await started.promise
      first.clientTransport.send.mockClear()
      first.clientTransport.bufferedBytes.mockReturnValue(maxSendBufferBytes)
      controller.abort()
      await cancelled
      expect(first.clientTransport.send).not.toHaveBeenCalled()
      expect(first.clientTransport.close).toHaveBeenCalledExactlyOnceWith(
        overflow,
      )

      await second.client.connect()
      second.clientTransport.send.mockClear()
      second.clientTransport.bufferedBytes.mockReturnValue(maxSendBufferBytes)
      second.serverTransport.send(JSON.stringify({ ctl: 'ping' }))
      expect(second.clientTransport.send).not.toHaveBeenCalled()
      expect(second.clientTransport.close).toHaveBeenCalledExactlyOnceWith(
        overflow,
      )
    } finally {
      pending.resolve(null)
      first.client.close()
      first.server.close()
      second.client.close()
      second.server.close()
    }
  })

  it('fails closed when a custom transport cannot report a valid backlog', async () => {
    const { client, clientTransport, server } = setup()
    try {
      clientTransport.bufferedBytes.mockReturnValue(NaN)
      await expect(client.connect()).rejects.toMatchObject({ code: 'CLOSED' })
      expect(clientTransport.send).not.toHaveBeenCalled()
      expect(clientTransport.close).toHaveBeenCalledExactlyOnceWith({
        kind: 'internal',
        message: 'send buffer unavailable',
      })
    } finally {
      client.close()
      server.close()
    }
  })
})
