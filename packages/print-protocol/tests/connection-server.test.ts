import { connect } from 'node:net'
import { describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'

import type { ConnectionServerOptions, TrustRecord } from '../src/server.js'

import { PROTOCOL_VERSION } from '../src/index.js'
import { createConnectionServer, parseOrigin } from '../src/server.js'

const origin = 'https://print.example.com'
const port = 18793

function createOptions(
  overrides: Partial<ConnectionServerOptions> = {},
): ConnectionServerOptions {
  const records = new Map<string, TrustRecord>()
  return {
    allowedOrigins: [],
    approve: async () => true,
    getJob: () => null,
    host: '127.0.0.1',
    listPrinters: () => [],
    port,
    service: { name: 'Test', version: '1.0.0' },
    submitJob: () => {
      throw new Error('Unexpected job')
    },
    trust: {
      add(webOrigin, account) {
        const record: TrustRecord = {
          account,
          createdAt: Date.now(),
          id: 'trust-1',
          origin: webOrigin,
        }
        records.set(record.id, record)
        return { record, token: 'stored-token' }
      },
      authenticate(webOrigin, token) {
        const record = records.get('trust-1')
        return record?.origin === webOrigin && token === 'stored-token'
          ? record
          : undefined
      },
      list: () => [...records.values()],
      remove(id) {
        records.delete(id)
      },
    },
    ...overrides,
  }
}

/** 以指定来源打开 WebSocket，并等待连接就绪。 */
function open(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { origin })
    socket.once('open', () => resolve(socket))
    socket.once('error', reject)
  })
}

/** 发送一条请求并返回成功结果。 */
function rpc<T>(
  socket: WebSocket,
  id: string,
  method: string,
  params: object = {},
): Promise<T> {
  return new Promise((resolve, reject) => {
    const handler = (data: Buffer) => {
      const response = JSON.parse(data.toString())
      if (response.id !== id) {
        return
      }

      socket.off('message', handler)
      if (response.ok) {
        resolve(response.result as T)
      } else {
        reject(new Error(response.error.code))
      }
    }
    socket.on('message', handler)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

/** 完成握手和配对，返回会话使用的信任记录 ID。 */
async function pair(
  server: { createPairing(): { code: string } },
  socket: WebSocket,
) {
  await rpc(socket, 'hello', 'hello', { protocol: PROTOCOL_VERSION })
  const { code } = server.createPairing()
  const result = await rpc<{ trustId: string }>(socket, 'pair', 'pair', {
    account: '',
    code,
  })
  return result.trustId
}

describe('web origin parsing', () => {
  it.each([
    'http://[::1]:5173',
    'https://example.com.',
    'https://example.com:444',
  ])('accepts the canonical origin %s', (value) =>
    expect(parseOrigin(value)).toBe(value),
  )

  it.each([
    'null',
    'http://localhost.',
    'http://127.1',
    'http://[0:0:0:0:0:0:0:1]',
    'https://EXAMPLE.com',
    'https://example.com:443',
    'https://example.com/',
    'https://example.com/?q=1',
    'https://example.com#fragment',
    ' https://example.com',
    'https://user@example.com',
    'http://example.com',
  ])('rejects an unsupported or noncanonical origin %s', (value) => {
    expect(() => parseOrigin(value)).toThrow()
  })
})

describe('Node connection server', () => {
  it('closes a revoked session with its policy reason', async () => {
    const server = await createConnectionServer(createOptions())
    try {
      const socket = await open(server.info().url)
      const trustId = await pair(server, socket)
      const closed = new Promise<{ code: number; reason: string }>(
        (resolve) => {
          socket.once('close', (code, reason) => {
            resolve({ code, reason: reason.toString() })
          })
        },
      )

      server.revoke(trustId)
      expect(await closed).toEqual({ code: 1008, reason: 'Trust revoked' })
      expect(server.info().connections).toBe(0)
    } finally {
      await server.close()
    }
  })

  it('closes promptly while a client holds an unfinished HTTP request', async () => {
    const server = await createConnectionServer(createOptions())
    const partial = connect(port, '127.0.0.1')
    const connected = new Promise<void>((resolve) => {
      partial.once('connect', () => {
        partial.write(`GET /v1 HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n`)
        resolve()
      })
    })
    try {
      await connected
      // 等服务端收到这段不完整的请求头。
      await new Promise((resolve) => setTimeout(resolve, 200))

      const outcome = await Promise.race([
        server.close().then(() => 'closed'),
        new Promise((resolve) => setTimeout(() => resolve('pending'), 2000)),
      ])
      expect(outcome).toBe('closed')
    } finally {
      partial.destroy()
      await server.close()
    }
  })
})
