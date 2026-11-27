import {
  parseResponse,
  PROTOCOL_VERSION,
  ProtocolError,
} from '@printstack/print-protocol'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validate, version } from 'uuid'
import { describe, expect, it, vi } from 'vitest'
import { WebSocket } from 'ws'

import type { JobRepository, PrintExecutor } from '../main/core/queue'

import { parseConnectionConfig } from '../main/core/config'
import { createJobQueue } from '../main/core/queue'
import { openTrustStore } from '../main/infrastructure/storage/trust'
import { createConnectionServer } from '../main/infrastructure/transport/server'

const config = {
  allowedOrigins: [],
  certificatePath: '',
  host: '127.0.0.1',
  keyPath: '',
  port: 18791,
  tlsEnabled: false,
}

function emptyRepository(): JobRepository {
  return {
    findRemoved: () => undefined,
    load: () => [],
    remove() {},
    save() {},
  }
}

function open(url: string, origin: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { origin })
    socket.once('open', () => resolve(socket))
    socket.once('error', reject)
  })
}

function rpc<T>(
  socket: WebSocket,
  method: string,
  params: object = {},
): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = Math.random().toString()
    const handler = (data: Buffer) => {
      const response = parseResponse(JSON.parse(data.toString()))
      if (response.id !== id) {
        return
      }
      socket.off('message', handler)
      if (!response.ok) {
        reject(new ProtocolError(response.error.code, response.error.message))
      } else {
        resolve(response.result as T)
      }
    }
    socket.on('message', handler)
    socket.send(JSON.stringify({ id, method, params }))
  })
}

describe('local web transport', () => {
  it('serves IPv6 loopback over plain WebSocket with TLS off even when paths are set', async () => {
    expect(() =>
      parseConnectionConfig({ ...config, host: '2001:db8::1' }),
    ).toThrow(/TLS/)
    expect(() =>
      parseConnectionConfig({ ...config, host: '0:0:0:0:0:0:0:0' }),
    ).toThrow(/IPv6/)
    const probe = createServer()
    const port = await new Promise<number>((resolve, reject) => {
      probe.once('error', reject)
      probe.listen(0, '::1', () => {
        const address = probe.address()
        probe.close(() => {
          if (address && typeof address === 'object') {
            resolve(address.port)
          } else {
            reject(new Error('Missing IPv6 address'))
          }
        })
      })
    })
    const directory = mkdtempSync(join(tmpdir(), 'print-trust-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const executor: PrintExecutor = {
      listPrinters: async () => [],
      async prepare() {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(emptyRepository(), executor)
    try {
      const server = await createConnectionServer({
        approve: async () => true,
        config: parseConnectionConfig({
          ...config,
          certificatePath: join(directory, 'unused-cert.pem'),
          host: '::1',
          keyPath: join(directory, 'unused-key.pem'),
          port,
        }),
        executor,
        queue,
        trust,
        version: '0.1.0',
      })
      try {
        expect(server.info().url).toBe(`ws://[::1]:${port}/v1`)
        const socket = await open(server.info().url, 'http://[::1]:5173')
        await expect(
          rpc(socket, 'hello', { protocol: PROTOCOL_VERSION }),
        ).resolves.toMatchObject({ protocol: PROTOCOL_VERSION })
      } finally {
        await server.close()
      }
    } finally {
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('persists an approved trust across restarts and revokes active sessions', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'print-trust-'))
    const path = join(directory, 'trust.sqlite')
    const repository = emptyRepository()
    const executor: PrintExecutor = {
      listPrinters: async () => [],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(repository, executor)
    let trust = openTrustStore(path)
    const approve = vi.fn(async () => true)
    let server = await createConnectionServer({
      approve,
      config,
      executor,
      queue,
      trust,
      version: '0.1.0',
    })
    try {
      const socket = await open(server.info().url, 'https://app.example.com')
      await expect(rpc(socket, 'printers.list')).rejects.toMatchObject({
        code: 'HANDSHAKE_REQUIRED',
      })
      expect(PROTOCOL_VERSION).toBe(2)
      for (const protocol of [1, PROTOCOL_VERSION + 1]) {
        await expect(rpc(socket, 'hello', { protocol })).rejects.toMatchObject({
          code: 'PROTOCOL_MISMATCH',
        })
      }
      await expect(
        rpc(socket, 'hello', { protocol: PROTOCOL_VERSION }),
      ).resolves.toMatchObject({ protocol: PROTOCOL_VERSION })
      await expect(rpc(socket, 'printers.list')).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      })
      const pairing = server.createPairing()
      const result = await rpc<{ token: string; trustId: string }>(
        socket,
        'pair',
        { account: 'alice', code: pairing.code },
      )
      expect(validate(result.trustId) && version(result.trustId) === 7).toBe(
        true,
      )
      expect(approve).toHaveBeenCalledWith(
        {
          account: 'alice',
          origin: 'https://app.example.com',
        },
        expect.any(AbortSignal),
      )
      expect(await rpc(socket, 'printers.list')).toEqual([])
      await expect(
        rpc(socket, 'jobs.submit', { request: {} }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      await expect(
        rpc(socket, 'jobs.get', { id: 'missing' }),
      ).rejects.toMatchObject({ code: 'JOB_NOT_FOUND' })
      await expect(rpc(socket, 'unknown')).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      const other = await open(server.info().url, 'https://other.example.com')
      await rpc(other, 'hello', { protocol: PROTOCOL_VERSION })
      await expect(
        rpc(other, 'authenticate', { token: result.token }),
      ).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' })
      await expect(
        rpc(other, 'pair', { account: '', code: pairing.code }),
      ).rejects.toMatchObject({ code: 'PAIRING_INVALID' })
      await server.close()
      trust.close()

      trust = openTrustStore(path)
      server = await createConnectionServer({
        approve,
        config,
        executor,
        queue,
        trust,
        version: '0.1.0',
      })
      const restored = await open(server.info().url, 'https://app.example.com')
      await rpc(restored, 'hello', { protocol: PROTOCOL_VERSION })
      await rpc(restored, 'authenticate', { token: result.token })
      expect(await rpc(restored, 'printers.list')).toEqual([])
      const closed = new Promise((resolve) => restored.once('close', resolve))
      server.revoke(result.trustId)
      await closed
      const revoked = await open(server.info().url, 'https://app.example.com')
      await rpc(revoked, 'hello', { protocol: PROTOCOL_VERSION })
      await expect(
        rpc(revoked, 'authenticate', { token: result.token }),
      ).rejects.toMatchObject({ code: 'AUTHENTICATION_FAILED' })
    } finally {
      await server.close()
      trust.close()
      await queue.stop()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('invalidates a code after five incorrect attempts', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'print-trust-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const executor: PrintExecutor = {
      listPrinters: async () => [],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(emptyRepository(), executor)
    const server = await createConnectionServer({
      approve: async () => true,
      config,
      executor,
      queue,
      trust,
      version: '0.1.0',
    })
    try {
      const socket = await open(server.info().url, 'https://app.example.com')
      const pairing = server.createPairing()
      await rpc(socket, 'hello', { protocol: PROTOCOL_VERSION })
      const wrong = pairing.code === '000000' ? '000001' : '000000'
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expect(
          rpc(socket, 'pair', { account: '', code: wrong }),
        ).rejects.toMatchObject({ code: 'PAIRING_INVALID' })
      }
      await expect(
        rpc(socket, 'pair', { account: '', code: pairing.code }),
      ).rejects.toMatchObject({ code: 'PAIRING_INVALID' })
    } finally {
      await server.close()
      trust.close()
      await queue.stop()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('applies configured connection and message limits at the WebSocket boundary', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'print-limits-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const executor: PrintExecutor = {
      listPrinters: async () => [],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(emptyRepository(), executor)
    const server = await createConnectionServer({
      approve: async () => true,
      config,
      executor,
      limits: { maxConnections: 1, maxMessageBytes: 256 },
      queue,
      trust,
      version: '0.1.0',
    })
    try {
      const socket = await open(server.info().url, 'https://app.example.com')
      const hello = await rpc<{
        limits: { maxConnections: number; maxMessageBytes: number }
      }>(socket, 'hello', { protocol: PROTOCOL_VERSION })
      expect(hello.limits).toMatchObject({
        maxConnections: 1,
        maxMessageBytes: 256,
      })
      await expect(
        open(server.info().url, 'https://app.example.com'),
      ).rejects.toThrow()
      const closed = new Promise((resolve) => socket.once('close', resolve))
      socket.send(
        JSON.stringify({
          id: 'large',
          method: 'hello',
          params: { data: '界'.repeat(100) },
        }),
      )
      await closed
      const replacement = await open(
        server.info().url,
        'https://app.example.com',
      )
      replacement.close()
    } finally {
      await server.close()
      trust.close()
      await queue.stop()
      rmSync(directory, { force: true, recursive: true })
    }
  })
})
