import { PROTOCOL_VERSION } from '@printstack/print-protocol'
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
      const pairing = server.createPairing()
      await client.pair(pairing.code, 'alice')
      expect(client.getStatus().state).toBe('connected')
      expect(await client.listPrinters()).toHaveLength(1)
      expect(await client.getRemoteStatus()).toMatchObject({
        protocol: PROTOCOL_VERSION,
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
      await expect(
        client.submit({ ...request, copies: 2 }),
      ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' })
      await vi.waitFor(async () => {
        expect(await client.getJob(job.id)).toMatchObject({
          id: job.id,
          status: 'submitted',
        })
      })
      expect(submit).toHaveBeenCalledTimes(1)
      await server.close()
      await vi.waitFor(() =>
        expect(client.getStatus().state).toBe('disconnected'),
      )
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
