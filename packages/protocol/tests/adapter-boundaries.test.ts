import type { AddressInfo } from 'node:net'

import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import { describe, expect, it, onTestFinished } from 'vitest'
import WebSocket from 'ws'

import type { WebSocketServerOptions } from '../src/adapters/node/websocket-server'

import { fromCloseCode, toCloseCode } from '../src/adapters/close-codes'
import { createWebSocketServer } from '../src/adapters/node/websocket-server'
import { Server } from '../src/server/server'

async function start(options: WebSocketServerOptions = {}) {
  const service = new Server({ allowUnauthenticated: true })
  const server = createWebSocketServer(service, {
    allowedOrigins: ['https://trusted.example'],
    ...options,
  })
  let closing: Promise<void> | undefined
  const close = () =>
    (closing ??= server.close().finally(() => service.close()))
  onTestFinished(close)
  if (!server.httpServer.listening) await once(server.httpServer, 'listening')
  const address = server.httpServer.address() as AddressInfo
  return {
    address,
    close,
    server,
    url: `ws://127.0.0.1:${address.port}/print`,
  }
}

function rejected(
  url: string,
  origin?: string,
  headers: Record<string, string> = {},
): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers, origin })
    socket.once('error', reject)
    socket.once('unexpected-response', (_request, response) => {
      resolve(response.statusCode ?? 0)
      socket.terminate()
    })
    socket.once('open', () => {
      socket.terminate()
      reject(new Error('unexpected open'))
    })
  })
}

describe('close code mapping', () => {
  it.each([
    ['protocol', 1002],
    ['policy', 1008],
    ['internal', 1011],
  ])('maps %s to its close code', (kind, code) => {
    expect(
      toCloseCode({
        kind: kind as 'internal' | 'policy' | 'protocol',
        message: 'm',
      }),
    ).toEqual({ code, reasonText: 'm' })
  })

  it('defaults to a normal closure without a reason', () => {
    expect(toCloseCode()).toEqual({ code: 1000, reasonText: '' })
  })

  it('truncates long reasons to 120 characters', () => {
    const mapped = toCloseCode({ kind: 'policy', message: 'x'.repeat(121) })
    expect(mapped.code).toBe(1008)
    expect(mapped.reasonText).toHaveLength(120)
  })

  it.each([
    [1000, undefined],
    [1001, undefined],
    [3000, undefined],
    [1002, 'protocol'],
    [1008, 'policy'],
    [1011, 'internal'],
  ])('restores the kind from close code %i', (code, kind) => {
    expect(fromCloseCode(code, '')?.kind).toBe(kind)
  })

  it('falls back to the kind name for empty reasons and round-trips', () => {
    expect(fromCloseCode(1008, '')).toEqual({
      kind: 'policy',
      message: 'policy',
    })
    expect(fromCloseCode(1011, 'boom')).toEqual({
      kind: 'internal',
      message: 'boom',
    })
    const original = { kind: 'protocol' as const, message: 'invalid frame' }
    const mapped = toCloseCode(original)
    expect(fromCloseCode(mapped.code, mapped.reasonText)).toEqual(original)
  })
})

describe('Node upgrade guards', () => {
  it('answers plain HTTP requests with 426', async () => {
    const env = await start()
    const response = await fetch(`http://127.0.0.1:${env.address.port}/print`)
    expect(response.status).toBe(426)
  })

  it('rejects upgrades with a mismatched authority and accepts the exact one', async () => {
    const env = await start({ authority: 'correct.example' })
    expect(
      await rejected(env.url, 'https://trusted.example', {
        host: 'wrong.example',
      }),
    ).toBe(403)
    const socket = new WebSocket(env.url, {
      headers: { host: 'correct.example' },
      origin: 'https://trusted.example',
    })
    onTestFinished(() => socket.terminate())
    await once(socket, 'open')
    socket.close()
    await once(socket, 'close')
  })

  it('destroys sockets for unknown paths', async () => {
    const env = await start()
    const socket = new WebSocket(env.url.replace(/\/print$/, '/other'), {
      origin: 'https://trusted.example',
    })
    onTestFinished(() => socket.terminate())
    await expect(once(socket, 'open')).rejects.toThrow()
    expect(env.server.connectionCount).toBe(0)
  })

  it('closes binary senders with close code 1003', async () => {
    const env = await start()
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    onTestFinished(() => socket.terminate())
    await once(socket, 'open')
    const closed = once(socket, 'close')
    socket.send(Buffer.from('binary'))
    const [code] = await closed
    expect(code).toBe(1003)
  })

  it('keeps a reused HTTP server listening after the adapter closes', async () => {
    const http = createHttpServer()
    http.listen(0, '127.0.0.1')
    onTestFinished(
      () =>
        new Promise<void>((resolve, reject) => {
          http.close((error) => (error ? reject(error) : resolve()))
        }),
    )
    await once(http, 'listening')
    const env = await start({ httpServer: http })
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    onTestFinished(() => socket.terminate())
    await once(socket, 'open')
    socket.close()
    await once(socket, 'close')
    await env.close()
    expect(http.listening).toBe(true)
  })
})
