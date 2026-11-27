import { PROTOCOL_VERSION } from '@printstack/print-protocol'
import { createPrintConnection } from '@printstack/print-studio/client'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket as NodeWebSocket } from 'ws'

import type { PrintExecutor } from '../main/core/queue'

import { createJobQueue, PrintCanceledError } from '../main/core/queue'
import { openTrustStore } from '../main/infrastructure/storage/trust'
import { createConnectionServer } from '../main/infrastructure/transport/server'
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
        port: 19843,
        tlsEnabled: false,
      },
      executor,
      queue,
      selectPrinter: selection.select,
      trust,
      version: '0.1.0',
    })
    const client = createPrintConnection({
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      await client.connect()
      await client.pair(server.createPairing().code, 'Alice')
      const printers = await client.listPrinters()
      expect(printers.find(/printer/i)?.name).toBe(printer.name)
      const submission = client.submit({ input: {}, template: { pages: [{}] } })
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

  it('restores trust after the service and web connection restart', async () => {
    vi.stubGlobal('WebSocket', BrowserSocket)
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const submit = vi
      .fn(async () => {})
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new PrintCanceledError('Print job canceled'))
    const executor: PrintExecutor = {
      listPrinters: async () => [
        {
          description: '',
          displayName: 'Printer',
          isDefault: true,
          name: 'printer',
        },
      ],
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: async () => {},
      submit,
    }
    const queue = createJobQueue(
      { findRemoved: () => undefined, load: () => [], remove() {}, save() {} },
      executor,
      { limits: { maxCopies: 101, maxJobs: 2, maxPages: 501 } },
    )
    const config = {
      allowedOrigins: [],
      certificatePath: '',
      host: '127.0.0.1',
      keyPath: '',
      port,
      tlsEnabled: false,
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
        protocol: PROTOCOL_VERSION,
      })
      const request = {
        copies: 1,
        input: {},
        template: { pages: [{}] },
      }
      const job = await client.submit(request)
      await vi.waitFor(async () => {
        expect(await client.getJob(job.id)).toMatchObject({
          id: job.id,
          status: 'submitted',
        })
      })
      const expanded = await client.submit({
        ...request,
        copies: 101,
        template: {
          pages: Array.from({ length: 501 }, () => {
            return {}
          }),
        },
      })
      expect(expanded.id).not.toBe(job.id)
      await expect(
        client.submit({
          ...request,
          copies: 102,
        }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      await vi.waitFor(async () => {
        expect(await client.getJob(expanded.id)).toMatchObject({
          error: 'Print job canceled',
          status: 'canceled',
        })
      })
      // 网页自带的去重键按 v1 协议被接受，并用于宿主队列的持久去重；
      // 提交时队列已满，最老的终态记录（job）被滚动淘汰。
      const keyed = await client.submit({
        ...request,
        idempotencyKey: 'print-1',
      })
      expect(keyed.id).not.toBe(job.id)
      expect(keyed.id).not.toBe(expanded.id)
      await expect(client.getJob(job.id)).rejects.toMatchObject({
        code: 'JOB_NOT_FOUND',
      })
      const repeatedKey = await client.submit({
        ...request,
        idempotencyKey: 'print-1',
      })
      expect(repeatedKey.id).toBe(keyed.id)
      await vi.waitFor(async () => {
        expect(await client.getJob(keyed.id)).toMatchObject({
          status: 'submitted',
        })
      })
      await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(3))
      // 队列在终态任务上滚动淘汰，最老的记录让位给新任务。
      const rolling = await client.submit(request)
      expect(rolling.id).not.toBe(keyed.id)
      await expect(client.getJob(expanded.id)).rejects.toMatchObject({
        code: 'JOB_NOT_FOUND',
      })
      await vi.waitFor(async () => {
        expect(await client.getJob(rolling.id)).toMatchObject({
          status: 'submitted',
        })
      })
      await vi.waitFor(async () => {
        expect(await client.getJob(keyed.id)).toMatchObject({
          status: 'submitted',
        })
      })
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
