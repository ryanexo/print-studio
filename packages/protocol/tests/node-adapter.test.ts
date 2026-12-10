import type { AddressInfo } from 'node:net'

import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'

import { isOriginAllowed } from '../src/adapters/node/origin'
import { createWebSocketServer } from '../src/adapters/node/websocket-server'
import { Server } from '../src/server/server'

async function start(maxMessageBytes = 512, maxSendBufferBytes?: number) {
  const service = new Server({
    allowUnauthenticated: true,
    limits: {
      maxMessageBytes,
      ...(maxSendBufferBytes === undefined ? {} : { maxSendBufferBytes }),
    },
  })
  const server = createWebSocketServer(service, {
    allowedOrigins: ['https://trusted.example'],
  })
  if (!server.httpServer.listening) await once(server.httpServer, 'listening')
  const address = server.httpServer.address() as AddressInfo
  return { server, service, url: `ws://127.0.0.1:${address.port}/print` }
}

function rejected(url: string, origin?: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, origin ? { origin } : {})
    socket.on('error', () => {
      // 升级请求被直接销毁时没有 HTTP 响应，以 -1 表示。
      resolve(-1)
    })
    socket.on('unexpected-response', (_request, response) => {
      resolve(response.statusCode ?? 0)
      socket.terminate()
    })
    socket.on('open', () => {
      socket.terminate()
      reject(new Error('unexpected open'))
    })
  })
}

describe('Node WebSocket boundary', () => {
  it('defaults to deny, including an empty allowlist; missing origin needs explicit opt-in', () => {
    expect(isOriginAllowed('https://example.com')).toBe(false)
    expect(isOriginAllowed('https://example.com', [])).toBe(false)
    expect(isOriginAllowed(undefined, ['https://example.com'])).toBe(false)
    expect(isOriginAllowed(undefined, [], true)).toBe(true)
    expect(isOriginAllowed(undefined, () => false, true)).toBe(true)
    expect(isOriginAllowed('https://app.example', () => true)).toBe(true)
    expect(isOriginAllowed('https://evil.example', [], true)).toBe(false)
  })

  it('reports only fixed upgrade rejection reasons and isolates failing observers', async () => {
    const diagnostics = vi.fn(() => {
      throw new Error('diagnostics failed')
    })
    const onUpgradeRejected = vi.fn(() => {
      throw new Error('observer failed')
    })
    const service = new Server({ allowUnauthenticated: true })
    const httpServer = createHttpServer()
    await once(httpServer.listen(0, '127.0.0.1'), 'listening')
    const address = httpServer.address() as AddressInfo
    const server = createWebSocketServer(service, {
      allowedOrigins: ['https://trusted.example'],
      authority: `127.0.0.1:${address.port}`,
      diagnostics,
      httpServer,
      onUpgradeRejected,
    })
    const url = (path: string) => `ws://127.0.0.1:${address.port}${path}`
    try {
      expect(await rejected(url('/other?sample=private'))).toBe(-1)
      expect(await rejected(url('/print'), 'https://unlisted.example')).toBe(
        403,
      )
      expect(await rejected(url('/print'))).toBe(403)
      expect(onUpgradeRejected.mock.calls).toEqual([
        ['PATH_MISMATCH'],
        ['ORIGIN_NOT_ALLOWED'],
        ['ORIGIN_MISSING'],
      ])
      expect(service.connectionCount).toBe(0)
    } finally {
      await server.close()
      service.close()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    }
  })

  it('rejects untrusted and absent origins and accepts an exact allowlisted origin', async () => {
    const env = await start()
    expect(await rejected(env.url, 'https://evil.example')).toBe(403)
    expect(await rejected(env.url)).toBe(403)
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    await once(socket, 'open')
    socket.close()
    await once(socket, 'close')
    await env.server.close()
    env.service.close()
  })

  it('notifies the host once when an accepted session socket closes', async () => {
    const onConnectionClosed = vi.fn()
    const service = new Server({
      allowUnauthenticated: true,
      onConnectionClosed,
    })
    const server = createWebSocketServer(service, {
      allowedOrigins: ['https://trusted.example'],
    })
    if (!server.httpServer.listening) await once(server.httpServer, 'listening')
    const address = server.httpServer.address() as AddressInfo
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/print`, {
      origin: 'https://trusted.example',
    })
    try {
      await once(socket, 'open')
      socket.terminate()
      await vi.waitFor(() =>
        expect(onConnectionClosed).toHaveBeenCalledExactlyOnceWith(
          {
            id: 'session-1',
            origin: 'https://trusted.example',
          },
          { kind: 'internal', message: 'websocket close 1006' },
        ),
      )
      expect(service.connectionCount).toBe(0)
    } finally {
      socket.terminate()
      await server.close()
      service.close()
    }
  })

  it('enforces the service message limit on fragmented WebSocket messages', async () => {
    const env = await start()
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    await once(socket, 'open')
    const responses = once(socket, 'message')
    socket.send(
      JSON.stringify({
        id: '1',
        method: 'handshake',
        params: { extensions: {}, protocol: [1] },
      }),
    )
    const [response] = await responses
    expect(JSON.parse(response.toString()).ok).toBe(true)
    const closed = once(socket, 'close')
    socket.send('x'.repeat(300), { fin: false })
    socket.send('x'.repeat(300), { fin: true })
    const [code] = await closed
    expect(code).toBe(1009)
    await env.server.close()
    env.service.close()
  })

  it('applies the runtime budget using the socket backlog', async () => {
    const env = await start(512, 128)
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    try {
      await once(socket, 'open')
      const buffered = vi
        .spyOn(WebSocket.prototype, 'bufferedAmount', 'get')
        .mockReturnValue(128)
      try {
        const closed = once(socket, 'close')
        socket.send(JSON.stringify({ ctl: 'ping' }))
        const [code, reason] = await closed
        expect(code).toBe(1008)
        expect(reason.toString()).toBe('send buffer limit')
      } finally {
        buffered.mockRestore()
      }
    } finally {
      socket.terminate()
      await env.server.close()
      env.service.close()
    }
  })
})
