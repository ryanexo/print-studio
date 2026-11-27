import { createPrintClient } from '@printstack/print-client'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket as NodeWebSocket } from 'ws'

import type { PrintExecutor } from '../main/core/queue'
import type { ConnectionConfig } from '../shared/contracts'

import { createJobQueue } from '../main/core/queue'
import { openTrustStore } from '../main/infrastructure/storage/trust'
import { createConnectionServer } from '../main/infrastructure/transport/server'
import { createPairingCodeService } from '../main/services/pairing-code'
import { createPrinterSelection } from '../main/services/printer-selection'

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
  it('routes a missing-default submission through desktop selection before queuing', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-selection-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const printer = {
      description: '',
      displayName: 'Printer',
      isDefault: false,
      name: 'printer',
    }
    const executor: PrintExecutor = {
      listPrinters: async () => [printer],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const selection = createPrinterSelection({
      activate() {},
      listPrinters: executor.listPrinters,
      publish() {},
    })
    const queue = createJobQueue(
      { findRemoved: () => undefined, load: () => [], remove() {}, save() {} },
      executor,
    )
    const server = await createConnectionServer({
      approve: async () => true,
      config: {
        allowedOrigins: [],
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19843,
        tlsEnabled: false,
      },
      executor,
      queue,
      selectPrinter: selection.select,
      trust,
    })
    const client = createPrintClient({
      account: 'Alice',
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      await client.connect()
      const printers = await client.printers.list()
      expect(printers[0]?.id).toBe(printer.name)
      const submission = client.print({ document: { pages: [{}] }, input: {} })
      await vi.waitFor(() =>
        expect(selection.current()).toMatchObject({ account: 'Alice', origin }),
      )
      expect(queue.list()).toHaveLength(0)
      const request = selection.current()
      if (!request) {
        throw new Error('Missing printer selection')
      }
      expect(selection.complete(request.id, printer.name)).toBe(true)
      await expect(submission).resolves.toMatchObject({
        printerName: printer.name,
      })
      expect(queue.list()).toHaveLength(1)
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('reports cancelled desktop printer selection as a submission error', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-cancel-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const executor: PrintExecutor = {
      listPrinters: async () => [
        {
          description: '',
          displayName: 'Printer',
          isDefault: false,
          name: 'printer',
        },
      ],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(
      { findRemoved: () => undefined, load: () => [], remove() {}, save() {} },
      executor,
    )
    const server = await createConnectionServer({
      approve: async () => true,
      config: {
        allowedOrigins: [],
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19844,
        tlsEnabled: false,
      },
      executor,
      queue,
      selectPrinter: async () => null,
      trust,
    })
    const client = createPrintClient({
      account: 'Alice',
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      await client.connect()
      await expect(
        client.print({ document: { pages: [{}] }, input: {} }),
      ).rejects.toMatchObject({ code: 'PRINTER_SELECTION_CANCELLED' })
      expect(queue.list()).toHaveLength(0)
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('requires a one-time pairing code when the listener is in code mode', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-code-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const executor: PrintExecutor = {
      listPrinters: async () => [],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit: async () => {},
    }
    const queue = createJobQueue(
      { findRemoved: () => undefined, load: () => [], remove() {}, save() {} },
      executor,
    )
    const approve = vi.fn(async () => true)
    const pairing = createPairingCodeService()
    const server = await createConnectionServer({
      approve,
      config: {
        allowedOrigins: [origin],
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'code',
        port: 19845,
        tlsEnabled: false,
      },
      executor,
      pairingCode: pairing,
      queue,
      trust,
    })
    const client = createPrintClient({
      account: 'Alice',
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      expect(server.info().pairing).toBeNull()
      await expect(client.connect()).rejects.toMatchObject({
        code: 'PAIRING_CODE_REQUIRED',
      })
      expect(client.state).toBe('authorization-required')
      const issued = pairing.create()
      expect(server.info().pairing).toMatchObject({ code: issued.code })
      const wrong = issued.code === '000000' ? '000001' : '000000'
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expect(client.pair(wrong)).rejects.toMatchObject({
          code: 'PAIRING_INVALID',
        })
      }
      // 五次错误后该码作废，正确码也不再可用。
      await expect(client.pair(issued.code)).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      expect(approve).not.toHaveBeenCalled()
      const fresh = pairing.create()
      await client.pair(fresh.code)
      expect(client.state).toBe('ready')
      expect(approve).toHaveBeenCalledTimes(1)
      // 配对码单次使用；同一实例已就绪时重复配对为空操作。
      const replay = createPrintClient({
        storage: null,
        url: server.info().url,
      })
      await expect(replay.pair(fresh.code)).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      replay.dispose()
      expect(await client.printers.list()).toEqual([])
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('restores credentials and submission receipts after restart, enforces owner and origin, and revokes sessions', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const submit = vi.fn(async () => {})
    const listPrinters = vi.fn(async () => [
      {
        description: '',
        displayName: 'Printer',
        isDefault: true,
        name: 'printer',
      },
    ])
    const executor: PrintExecutor = {
      listPrinters,
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit,
    }
    const queue = createJobQueue(
      { findRemoved: () => undefined, load: () => [], remove() {}, save() {} },
      executor,
    )
    const config: ConnectionConfig = {
      allowedOrigins: [origin],
      certificatePath: '',
      host: '127.0.0.1',
      keyPath: '',
      pairingMode: 'approval',
      port,
      tlsEnabled: false,
    }
    const approve = vi.fn(async () => true)
    const start = () =>
      createConnectionServer({ approve, config, executor, queue, trust })
    let server = await start()
    const storage = memoryStorage()
    const url = server.info().url
    const client = createPrintClient({ storage, url })
    const stranger = createPrintClient({ storage: null, url })
    try {
      await expect(
        new Promise((_resolve, reject) => {
          const denied = new NodeWebSocket(url, {
            origin: 'https://other.example.com',
          })
          denied.once('error', reject)
        }),
      ).rejects.toThrow('403')
      await Promise.all([client.connect(), client.connect()])
      expect(approve).toHaveBeenCalledTimes(1)
      expect(client.state).toBe('ready')
      expect(await client.printers.list()).toMatchObject([{ id: 'printer' }])
      const request = {
        document: { pages: [{}] },
        idempotencyKey: 'one',
        input: {},
      }
      const job = await client.print(request)
      expect(
        await client.jobs.wait(job.id, { intervalMs: 5, timeoutMs: 1000 }),
      ).toMatchObject({ status: 'submitted' })
      await expect(stranger.jobs.get(job.id)).rejects.toMatchObject({
        code: 'JOB_NOT_FOUND',
      })
      await expect(stranger.jobs.cancel(job.id)).rejects.toMatchObject({
        code: 'JOB_NOT_FOUND',
      })
      expect(await stranger.jobs.list()).toEqual([])
      await server.close()
      await vi.waitFor(() => expect(client.state).toBe('reconnecting'))
      server = await start()
      listPrinters.mockResolvedValue([])
      expect(await client.print(request)).toMatchObject({ id: job.id })
      await expect(
        client.print({ ...request, copies: 2 }),
      ).rejects.toMatchObject({
        code: 'IDEMPOTENCY_CONFLICT',
        idempotencyKey: 'one',
      })
      await expect(
        client.print({ ...request, idempotencyKey: 'two' }),
      ).rejects.toMatchObject({ code: 'PRINTER_UNAVAILABLE' })
      expect(submit).toHaveBeenCalledTimes(1)
      expect(approve).toHaveBeenCalledTimes(2)
      const record = server.info().trusts[0]
      expect(record).not.toHaveProperty('tokenHash')
      server.revoke(record.id)
      await vi.waitFor(() => expect(client.state).toBe('reconnecting'))
      await vi.waitFor(
        () => expect(client.state).toBe('authorization-required'),
        { timeout: 3000 },
      )
    } finally {
      client.dispose()
      stranger.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })
})
