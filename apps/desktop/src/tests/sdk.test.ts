import { createPrintClient } from '@printstack/bridge'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WebSocket as NodeWebSocket } from 'ws'

import type { PrintExecutor } from '../main/core/queue'
import type {
  ConnectionConfig,
  PairingApprovalOutcome,
} from '../shared/contracts'
import type { DiagnosticEntry } from '../shared/diagnostics'

import { createJobQueue } from '../main/core/queue'
import { openTrustStore } from '../main/infrastructure/storage/trust'
import { createConnectionServer } from '../main/infrastructure/transport/server'
import { createPairingCodeService } from '../main/services/pairing-code'
import { createPrinterSelection } from '../main/services/printer-selection'
import { createTestJobStore } from './support/job-store'

const printerSettings = {
  current: () => {
    return { defaultPrinter: null }
  },
  silentTarget: () => null,
}
const origin = 'https://app.example.com'
const port = 18792

/** 用真实 Node WebSocket 模拟浏览器发送指定 Origin。 */
function stubBrowserSocket(originHeader = origin): void {
  const socket = Object.assign(
    function BrowserSocket(url: string | URL): NodeWebSocket {
      return new NodeWebSocket(url, { origin: originHeader })
    },
    { OPEN: NodeWebSocket.OPEN },
  )
  vi.stubGlobal('WebSocket', socket)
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
  it('routes a missing-default preview submission directly to the print window', async () => {
    stubBrowserSocket()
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
      preview: vi.fn(async () => {}),
      submit: async () => {},
    }
    const selection = createPrinterSelection({
      activate() {},
      listPrinters: executor.listPrinters,
      publish() {},
    })
    const queue = createJobQueue(createTestJobStore(), executor)
    const snapshots: Array<{ connections: number; trusts: number }> = []
    const onChange = vi.fn(() => {
      const info = server.info()
      snapshots.push({
        connections: info.connections,
        trusts: info.trusts.length,
      })
    })
    const server = await createConnectionServer({
      approve: async () => 'approved',
      config: {
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19843,
        tlsEnabled: false,
      },
      onChange,
      printerSettings: {
        ...printerSettings,
        listPrinters: executor.listPrinters,
      },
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
      await expect(client.getDesktopInfo(['pairingMode'])).resolves.toEqual({
        pairingMode: 'approval',
      })
      expect(snapshots).toEqual([])
      await client.pair()
      expect(snapshots).toEqual([
        { connections: 0, trusts: 1 },
        { connections: 1, trusts: 1 },
      ])
      const printers = await client.printers.list()
      expect(printers[0]?.id).toBe(printer.name)
      await expect(
        client.print({ document: { pages: [{}] }, input: {} }),
      ).resolves.toMatchObject({
        printerName: printer.name,
      })
      await vi.waitFor(() => expect(executor.preview).toHaveBeenCalledOnce())
      expect(selection.current()).toBeNull()
      expect(queue.list()).toHaveLength(1)
      client.disconnect()
      await vi.waitFor(() => expect(snapshots).toHaveLength(3))
      expect(snapshots[2]).toEqual({ connections: 0, trusts: 1 })
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('offers a one-time device choice when the configured silent target is unavailable', async () => {
    stubBrowserSocket()
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-fallback-'))
    const trust = openTrustStore(join(directory, 'trust.sqlite'))
    const printer = {
      description: '',
      displayName: 'Labels',
      isDefault: true,
      name: 'labels',
    }
    const explicit = { ...printer, isDefault: false, name: 'explicit' }
    const listPrinters = vi.fn(async () => [printer, explicit])
    const executor: PrintExecutor = {
      listPrinters,
      prepare: async () => {
        return { content: '', warnings: [] }
      },
      preview: vi.fn(async () => {}),
      submit: vi.fn(async () => {}),
    }
    const selection = createPrinterSelection({
      activate() {},
      listPrinters: executor.listPrinters,
      publish() {},
    })
    const onSubmitted = vi.fn()
    const queue = createJobQueue(createTestJobStore(), executor, {
      onSubmitted,
    })
    const server = await createConnectionServer({
      approve: async () => 'approved',
      config: {
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19846,
        tlsEnabled: false,
      },
      printerSettings: {
        ...printerSettings,
        listPrinters: executor.listPrinters,
        silentTarget: () => 'missing',
      },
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
      await client.pair()
      const request = {
        document: { pages: [{}] },
        idempotencyKey: 'fallback',
        input: {},
        options: { mode: 'silent' as const },
      }
      const pending = client.print(request)
      await vi.waitFor(() =>
        expect(selection.current()).toMatchObject({
          unavailableTarget: 'missing',
        }),
      )
      expect(queue.list()).toHaveLength(0)
      const current = selection.current()
      if (!current) {
        throw new Error('Missing printer selection')
      }
      expect(selection.complete(current.id, printer.name)).toBe(true)
      const job = await pending
      expect(job.printerName).toBe(printer.name)
      await vi.waitFor(() =>
        expect(onSubmitted).toHaveBeenCalledExactlyOnceWith(printer.name),
      )
      await expect(client.print(request)).resolves.toMatchObject({ id: job.id })
      await expect(
        client.print({
          ...request,
          idempotencyKey: 'explicit',
          printerId: explicit.name,
        }),
      ).resolves.toMatchObject({ printerName: explicit.name })
      listPrinters.mockResolvedValue([])
      await expect(
        client.print({ ...request, idempotencyKey: 'no-printers' }),
      ).rejects.toMatchObject({ code: 'PRINTER_UNAVAILABLE' })
      expect(executor.preview).not.toHaveBeenCalled()
      expect(selection.current()).toBeNull()
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('reports cancelled desktop printer selection as a submission error', async () => {
    stubBrowserSocket()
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
    const queue = createJobQueue(createTestJobStore(), executor)
    const server = await createConnectionServer({
      approve: async () => 'approved',
      config: {
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19844,
        tlsEnabled: false,
      },
      printerSettings: {
        ...printerSettings,
        listPrinters: executor.listPrinters,
      },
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
      await client.pair()
      await expect(
        client.print({
          document: { pages: [{}] },
          input: {},
          options: { mode: 'silent' },
        }),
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
    stubBrowserSocket()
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
    const queue = createJobQueue(createTestJobStore(), executor)
    const approve = vi.fn(
      async (): Promise<PairingApprovalOutcome> => 'approved',
    )
    const pairing = createPairingCodeService()
    const server = await createConnectionServer({
      approve,
      config: {
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'code',
        port: 19845,
        tlsEnabled: false,
      },
      pairingCode: pairing,
      printerSettings: {
        ...printerSettings,
        listPrinters: executor.listPrinters,
      },
      queue,
      trust,
    })
    const client = createPrintClient({
      account: 'Alice',
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      await expect(client.getDesktopInfo(['pairingMode'])).resolves.toEqual({
        pairingMode: 'code',
      })
      expect(client.state).toBe('disconnected')
      expect(approve).not.toHaveBeenCalled()
      expect(server.info().pairing).toBeNull()
      await expect(client.connect()).resolves.toBe('authorization-required')
      await expect(client.pair()).rejects.toMatchObject({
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
      pairing.dispose()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })

  it('restores credentials and submission receipts after restart, enforces owner and origin, and revokes sessions', async () => {
    stubBrowserSocket()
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
    const queue = createJobQueue(createTestJobStore(), executor)
    const config: ConnectionConfig = {
      certificatePath: '',
      host: '127.0.0.1',
      keyPath: '',
      pairingMode: 'approval',
      port,
      tlsEnabled: false,
    }
    const approve = vi.fn(
      async (): Promise<PairingApprovalOutcome> => 'approved',
    )
    const start = () =>
      createConnectionServer({
        approve,
        config,
        printerSettings: {
          ...printerSettings,
          listPrinters: executor.listPrinters,
        },
        queue,
        trust,
      })
    let server = await start()
    const storage = memoryStorage()
    const url = server.info().url
    const client = createPrintClient({ storage, url })
    const stranger = createPrintClient({ storage: null, url })
    try {
      for (const origin of [
        undefined,
        'null',
        'https://other.example.com/path',
      ]) {
        await expect(
          new Promise<void>((resolve, reject) => {
            const denied = new NodeWebSocket(url, { origin })
            denied.once('open', () => {
              denied.close()
              resolve()
            })
            denied.once('error', reject)
          }),
        ).rejects.toThrow('403')
      }
      await Promise.all([client.pair(), client.pair()])
      expect(approve).toHaveBeenCalledTimes(1)
      expect(client.state).toBe('ready')
      const otherStorage = memoryStorage()
      const key = storage.key(0)
      const token = key && storage.getItem(key)
      if (!key || !token) {
        throw new Error('Missing credential after pairing')
      }
      otherStorage.setItem(key, token)
      stubBrowserSocket('http://app.example.com')
      const other = createPrintClient({ storage: otherStorage, url })
      try {
        await expect(other.connect()).resolves.toBe('authorization-required')
        expect(approve).toHaveBeenCalledTimes(1)
        approve.mockResolvedValueOnce('denied')
        await expect(other.pair()).rejects.toMatchObject({
          code: 'AUTHENTICATION_FAILED',
        })
        expect(approve).toHaveBeenLastCalledWith(
          expect.objectContaining({ origin: 'http://app.example.com' }),
          expect.any(AbortSignal),
        )
        await other.pair()
        expect(other.state).toBe('ready')
        expect(server.info().trusts).toContainEqual(
          expect.objectContaining({ origin: 'http://app.example.com' }),
        )
      } finally {
        other.dispose()
        stubBrowserSocket()
      }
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
      await stranger.pair()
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
      expect(approve).toHaveBeenCalledTimes(4)
      const record = server
        .info()
        .trusts.find((entry) => entry.origin === origin)
      if (!record) {
        throw new Error('Missing HTTPS trust after reconnecting')
      }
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

  it('records connection, pairing and print actions in the diagnostic log', async () => {
    stubBrowserSocket()
    const directory = mkdtempSync(join(tmpdir(), 'print-sdk-audit-'))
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
    const queue = createJobQueue(createTestJobStore(), executor)
    const entries: DiagnosticEntry[] = []
    const disconnect = vi.fn()
    const updateHandler = () => {
      throw new Error('Unexpected update request')
    }
    const approve = vi
      .fn<() => Promise<PairingApprovalOutcome>>()
      .mockResolvedValueOnce('denied')
      .mockResolvedValue('approved')
    const server = await createConnectionServer({
      approve,
      config: {
        certificatePath: '',
        host: '127.0.0.1',
        keyPath: '',
        pairingMode: 'approval',
        port: 19843,
        tlsEnabled: false,
      },
      log: (entry) => entries.push(entry),
      printerSettings: {
        ...printerSettings,
        listPrinters: executor.listPrinters,
      },
      queue,
      trust,
      update: {
        close: async () => {},
        disconnect,
        handlers: {
          'update.append': updateHandler,
          'update.cancel': updateHandler,
          'update.check': updateHandler,
          'update.finish': updateHandler,
          'update.offer': updateHandler,
        },
      },
    })
    const client = createPrintClient({
      account: 'Alice',
      storage: memoryStorage(),
      url: server.info().url,
    })
    try {
      // 不合规来源的升级请求被拒绝并留痕。
      await expect(
        new Promise<void>((resolve, reject) => {
          const denied = new NodeWebSocket(server.info().url, {
            origin: 'null',
          })
          denied.once('open', () => {
            denied.close()
            resolve()
          })
          denied.once('error', reject)
        }),
      ).rejects.toThrow('403')
      await client.test()
      await expect(client.getDesktopInfo(['pairingMode'])).resolves.toEqual({
        pairingMode: 'approval',
      })
      await vi.waitFor(() =>
        expect(disconnect).toHaveBeenCalledWith('session-2'),
      )
      const publicInfo = entries.find(
        (entry) => entry.event === 'connection.public_info',
      )
      expect(publicInfo).toMatchObject({
        details: { method: 'desktop-info.get' },
        outcome: 'succeeded',
      })
      expect(entries).toContainEqual(
        expect.objectContaining({
          details: expect.objectContaining({
            sessionId: publicInfo?.details?.sessionId,
          }),
          event: 'connection.handshake',
          outcome: 'succeeded',
        }),
      )
      await expect(client.pair()).rejects.toMatchObject({
        code: 'AUTHENTICATION_FAILED',
      })
      expect(entries).toContainEqual(
        expect.objectContaining({
          details: expect.objectContaining({
            reason: 'USER_DENIED',
            sessionId: expect.any(String),
          }),
          event: 'pairing.authorization',
          outcome: 'rejected',
        }),
      )
      await client.pair()
      const job = await client.print({
        document: { pages: [{}] },
        idempotencyKey: 'audit',
        input: {},
      })
      server.revoke(server.info().trusts[0].id)
      await vi.waitFor(() =>
        expect(entries.map((entry) => entry.message)).toContain('网页断开'),
      )
      const messages = entries.map((entry) => entry.message)
      expect(messages).toContain('网页接入被拒')
      expect(entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            domain: 'connection',
            level: 'warn',
            message: '网页接入被拒',
          }),
          expect.objectContaining({
            domain: 'connection',
            level: 'info',
            message: '网页连接',
          }),
          expect.objectContaining({
            domain: 'connection',
            level: 'info',
            message: '认证成功',
          }),
          expect.objectContaining({
            details: expect.objectContaining({ origin: origin }),
            domain: 'pairing',
            level: 'info',
            message: '配对成功',
          }),
          expect.objectContaining({
            details: expect.objectContaining({ job: job.id }),
            domain: 'print',
            level: 'info',
            message: '打印提交',
          }),
          expect.objectContaining({
            domain: 'connection',
            level: 'info',
            message: '网页断开',
          }),
          expect.objectContaining({
            details: expect.objectContaining({ origin: origin }),
            domain: 'pairing',
            level: 'info',
            message: '撤销信任',
          }),
        ]),
      )
      // 日志不得包含令牌或其摘要。
      expect(JSON.stringify(entries)).not.toContain('token')
    } finally {
      client.dispose()
      await server.close()
      await queue.stop()
      trust.close()
      rmSync(directory, { force: true, recursive: true })
    }
  })
})
