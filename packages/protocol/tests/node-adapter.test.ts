import type { AddressInfo } from 'node:net'

import { once } from 'node:events'
import { describe, expect, it } from 'vitest'
import WebSocket from 'ws'

import { isOriginAllowed } from '../src/adapters/node/origin.ts'
import { createConnectionServer } from '../src/adapters/node/server.ts'
import { ProtocolServer } from '../src/server/service.ts'

async function start(maxMessageBytes = 512) {
  const service = new ProtocolServer({
    allowUnauthenticated: true,
    limits: { maxMessageBytes },
  })
  const server = createConnectionServer(service, {
    allowedOrigins: ['https://trusted.example'],
  })
  if (!server.http.listening) await once(server.http, 'listening')
  const address = server.http.address() as AddressInfo
  return { server, service, url: `ws://127.0.0.1:${address.port}/print` }
}

function rejected(url: string, origin?: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, origin ? { origin } : {})
    socket.on('error', () => {})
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

  it('enforces the service message limit on fragmented WebSocket messages', async () => {
    const env = await start()
    const socket = new WebSocket(env.url, { origin: 'https://trusted.example' })
    await once(socket, 'open')
    const responses = once(socket, 'message')
    socket.send(
      JSON.stringify({
        id: '1',
        method: 'handshake',
        params: { extensions: {}, protocol: [2] },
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
})
