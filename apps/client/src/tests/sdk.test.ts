import { createPrintConnection } from '@printstack/print-studio/client'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket as NodeWebSocket } from 'ws'

import type { PrintExecutor } from '../main/core/queue'

import { createJobQueue } from '../main/core/queue'
import { openTrustStore } from '../main/storage/trust'
import { createConnectionServer } from '../main/transport/server'

const origin = 'https://app.example.com'
const port = 18792

class BrowserSocket extends NodeWebSocket {
  constructor(url: string | URL) {
    super(url, { origin })
  }
}

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
    removeItem: (key) => {
      values.delete(key)
    },
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('desktop web SDK', () => {
  it('restores trust after the service and web connection restart', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const submit = vi.fn(async () => {})
    const executor: PrintExecutor = {
      listPrinters: async () => [
        { description: '', displayName: 'Printer', name: 'printer' },
      ],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      submit,
    }
    const queue = createJobQueue(
      { load: () => [], remove() {}, save() {} },
      executor,
      { limits: { maxCopies: 101, maxJobs: 2, maxPages: 501 } },
    )
    const config = {
      allowedOrigins: [],
      certificatePath: '',
      host: '127.0.0.1',
      keyPath: '',
      port,
    }
    const approve = vi.fn(async () => true)
    const start = () =>
      createConnectionServer({
        approve,
        config,
        executor,
        limits: { maxConnections: 3, maxMessageBytes: 4096 },
        queue,
        trust,
        version: '0.1.0',
      })
    let server = await start()
    const storage = memoryStorage()
    const client = createPrintConnection({ storage, url: server.info().url })
    let reopened: ReturnType<typeof createPrintConnection> | undefined
    try {
      await client.connect()
      expect(client.getStatus().state).toBe('pairing-required')
      expect(client.getStatus().limits).toMatchObject({
        maxConnections: 3,
        maxMessageBytes: 4096,
        print: { maxCopies: 101, maxJobs: 2, maxPages: 501 },
      })
      const pairing = server.createPairing()
      await client.pair(pairing.code, 'alice')
      expect(client.getStatus().state).toBe('connected')
      expect(await client.listPrinters()).toHaveLength(1)
      expect(await client.getRemoteStatus()).toMatchObject({
        limits: { print: { maxJobs: 2 } },
        protocol: 1,
      })
      const request = {
        copies: 1,
        document: { pages: [{}] },
        idempotencyKey: 'print-1',
        input: {},
        printerName: 'printer',
      }
      const job = await client.submit(request)
      const duplicate = await client.submit(request)
      expect(duplicate.id).toBe(job.id)
      const reordered = await client.submit({
        ...request,
        document: { pages: [{}] },
        input: {},
      })
      expect(reordered.id).toBe(job.id)
      const expanded = await client.submit({
        ...request,
        copies: 101,
        document: {
          pages: Array.from({ length: 501 }, () => {
            return {}
          }),
        },
        idempotencyKey: 'large-print',
      })
      expect(expanded.id).not.toBe(job.id)
      await expect(
        client.submit({
          ...request,
          copies: 102,
          idempotencyKey: 'over-limit',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      await expect(
        client.submit({ ...request, idempotencyKey: 'queue-full' }),
      ).rejects.toMatchObject({ code: 'QUEUE_FULL' })
      await expect(
        client.submit({ ...request, copies: 2 }),
      ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
      await vi.waitFor(async () => {
        expect(await client.getJob(job.id)).toMatchObject({
          id: job.id,
          status: 'submitted',
        })
      })
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
      await server.close()
      await vi.waitFor(() =>
        expect(client.getStatus().state).toBe('disconnected'),
      )
      expect(client.getStatus().limits).toBeNull()
      server = await start()
      await vi.waitFor(
        () => expect(client.getStatus().state).toBe('connected'),
        { timeout: 6000 },
      )
      expect(await client.listPrinters()).toHaveLength(1)
      expect(server.info().trusts).toHaveLength(1)
      client.dispose()
      reopened = createPrintConnection({ storage, url: server.info().url })
      await reopened.connect()
      expect(reopened.getStatus().state).toBe('connected')
      expect(await reopened.listPrinters()).toHaveLength(1)
      expect(approve).toHaveBeenCalledTimes(1)
    } finally {
      reopened?.dispose()
      client.dispose()
      await server.close()
      trust.close()
      await queue.stop()
      rmSync(directory, { force: true, recursive: true })
    }
  })
})
