import type { ServerLimits, TransportOpener } from '@printstack/protocol'
import type { AddressInfo } from 'node:net'

import {
  createLoopbackPair,
  DEFAULT_SERVER_LIMITS,
  Server,
} from '@printstack/protocol'
import { createWebSocketServer } from '@printstack/protocol/node'
import { once } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

import type { PrintClient, PrintClientHandlers } from '../src/index'

import {
  createPrintClient,
  decodeSubmission,
  DEFAULT_PRINT_LIMITS,
  isTerminalStatus,
  MAX_DIRECT_BYTES,
  MAX_SUBMIT_BYTES,
  parsePrintPayload,
  parsePrintRequest,
  registerPrintClient,
} from '../src/index'

const job = {
  createdAt: 1,
  id: 'job',
  printerName: 'printer',
  sequence: 1,
  source: 'web',
  status: 'queued' as const,
  updatedAt: 1,
  warnings: [],
}

async function host({
  limits,
  overrides,
  websocket = false,
}: {
  limits?: Partial<ServerLimits>
  overrides?: Partial<PrintClientHandlers>
  websocket?: boolean
} = {}) {
  const server = new Server({
    authenticate: async () => ({ id: 'test' }),
    limits,
  })
  const submit = vi.fn(() => job)
  registerPrintClient(server, {
    'pairing.pair': () => ({ token: 'capacity-test' }),
    'print.jobs.cancel': () => job,
    'print.jobs.get': () => job,
    'print.jobs.list': () => [job],
    'print.jobs.submit': submit,
    'print.printers.list': () => [],
    ...overrides,
  })
  let url: string | undefined
  let open: TransportOpener | undefined
  const socket = websocket
    ? createWebSocketServer(server, { allowNoOrigin: true })
    : undefined
  if (socket) {
    if (!socket.httpServer.listening) await once(socket.httpServer, 'listening')
    const address = socket.httpServer.address() as AddressInfo
    url = `ws://127.0.0.1:${address.port}/print`
  } else {
    open = async () => {
      const pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    }
  }
  const clients = new Set<PrintClient>()
  return {
    client() {
      const client = createPrintClient({
        open,
        storage: {
          getItem: () => 'capacity-test',
          removeItem() {},
          setItem() {},
        },
        url,
      })
      clients.add(client)
      return client
    },
    async close() {
      for (const client of clients) client.dispose()
      server.close()
      await socket?.close()
    },
    server,
    submit,
  }
}

function holdHandlers(expected: number) {
  const entered = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  let active = 0
  let peak = 0
  return {
    entered: entered.promise,
    async hold<T>(result: T): Promise<T> {
      peak = Math.max(peak, ++active)
      if (active === expected) entered.resolve()
      try {
        await release.promise
        return result
      } finally {
        active--
      }
    },
    get peak() {
      return peak
    },
    release: release.resolve,
  }
}

describe('Bridge capacity boundaries', () => {
  it.each([false, true])(
    'admits 100 live sessions, rejects the 101st and reuses a slot (WebSocket=%s)',
    async (websocket) => {
      const fixture = await host({ websocket })
      try {
        const clients = Array.from(
          { length: DEFAULT_SERVER_LIMITS.maxConnections },
          () => fixture.client(),
        )
        for (const client of clients) await client.connect()
        expect(fixture.server.connectionCount).toBe(100)
        const extra = fixture.client()
        await expect(extra.connect()).rejects.toMatchObject({ code: 'CLOSED' })
        expect(fixture.server.connectionCount).toBe(100)
        clients[0]?.dispose()
        await vi.waitFor(() => expect(fixture.server.connectionCount).toBe(99))
        await extra.connect()
        expect(fixture.server.connectionCount).toBe(100)
        expect(await extra.jobs.get('job')).toEqual(job)
      } finally {
        await fixture.close()
      }
      expect(fixture.server.connectionCount).toBe(0)
    },
    20_000,
  )

  it('holds 16 requests for one method across connections and leaves another method available', async () => {
    const gate = holdHandlers(16)
    const fixture = await host({
      overrides: { 'print.jobs.get': () => gate.hold(job) },
    })
    try {
      const first = fixture.client()
      const second = fixture.client()
      await Promise.all([first.connect(), second.connect()])
      const work = Promise.all(
        Array.from({ length: 16 }, () => first.jobs.get('job')),
      )
      await gate.entered
      await expect(second.jobs.get('job')).rejects.toMatchObject({
        code: 'SERVER_BUSY',
      })
      await expect(second.printers.list()).resolves.toEqual([])
      gate.release()
      await expect(work).resolves.toHaveLength(16)
      await expect(second.jobs.get('job')).resolves.toMatchObject({
        id: job.id,
      })
      expect(gate.peak).toBe(16)
    } finally {
      gate.release()
      await fixture.close()
    }
  })

  it('holds 32 mixed RPCs and queues exactly 128 more on a single connection', async () => {
    const gate = holdHandlers(32)
    const fixture = await host({
      overrides: {
        'print.jobs.get': () => gate.hold(job),
        'print.jobs.list': () => gate.hold([job]),
      },
    })
    try {
      const client = fixture.client()
      await client.connect()
      const call = (index: number) =>
        index % 2 === 0 ? client.jobs.get('job') : client.jobs.list()
      const first = Promise.all(
        Array.from({ length: 32 }, (_, index) => call(index)),
      )
      await gate.entered
      const queued = Promise.all(
        Array.from({ length: 128 }, (_, index) => call(index)),
      )
      await expect(call(0)).rejects.toMatchObject({ code: 'CLIENT_OVERLOADED' })
      gate.release()
      await expect(first).resolves.toHaveLength(32)
      await expect(queued).resolves.toHaveLength(128)
      expect(gate.peak).toBe(32)
    } finally {
      gate.release()
      await fixture.close()
    }
  })

  it.each([false, true])(
    'saturates the aggregate budget with the method ceiling raised (WebSocket=%s)',
    async (websocket) => {
      const gate = holdHandlers(256)
      const fixture = await host({
        limits: { maxMethodInFlightRequests: 256 },
        overrides: { 'print.jobs.get': () => gate.hold(job) },
        websocket,
      })
      try {
        const clients = Array.from({ length: 16 }, () => fixture.client())
        await Promise.all(clients.map((client) => client.connect()))
        const work = Promise.all(
          clients.flatMap((client) =>
            Array.from({ length: 16 }, () => client.jobs.get('job')),
          ),
        )
        await gate.entered
        const extra = fixture.client()
        await extra.connect()
        await expect(extra.printers.list()).rejects.toMatchObject({
          code: 'SERVER_BUSY',
        })
        gate.release()
        await expect(work).resolves.toHaveLength(256)
        await expect(extra.printers.list()).resolves.toEqual([])
        expect(gate.peak).toBe(256)
      } finally {
        gate.release()
        await fixture.close()
      }
    },
    20_000,
  )

  it('accepts the exact JSON submission budget and rejects one more UTF-8 byte', async () => {
    const fixture = await host({ websocket: true })
    const skeleton = {
      copies: 1,
      document: { pages: [{}] },
      idempotencyKey: 'exact',
      input: { value: '' },
    }
    const budget =
      MAX_SUBMIT_BYTES - Buffer.byteLength(JSON.stringify(skeleton))
    const value = '中'.repeat(Math.floor(budget / 3)) + 'a'.repeat(budget % 3)
    try {
      const client = fixture.client()
      await expect(
        client.print({ ...skeleton, input: { value } }),
      ).resolves.toMatchObject({ id: job.id })
      await expect(
        client.print({ ...skeleton, input: { value: value + 'a' } }),
      ).rejects.toMatchObject({
        code: 'MESSAGE_TOO_LARGE',
        idempotencyKey: 'exact',
      })
      expect(fixture.submit).toHaveBeenCalledOnce()
      expect(MAX_SUBMIT_BYTES).toBe(5_241_856)
    } finally {
      await fixture.close()
    }
  }, 20_000)

  it.each(['html', 'pdf'] as const)(
    'checks the exact Base64-expanded budget for %s',
    async (type) => {
      const fixture = await host({ websocket: true })
      const skeleton = {
        content: { data: '', type },
        copies: 1,
        idempotencyKey: 'exact',
        input: {},
      }
      const maximum =
        Math.floor(
          (MAX_SUBMIT_BYTES - Buffer.byteLength(JSON.stringify(skeleton))) / 4,
        ) * 3
      try {
        const client = fixture.client()
        const send = (bytes: number) =>
          type === 'html'
            ? client.printHTML('x'.repeat(bytes), { idempotencyKey: 'exact' })
            : client.printPDF(new Uint8Array(bytes), {
                idempotencyKey: 'exact',
              })
        await expect(send(maximum)).resolves.toMatchObject({ id: job.id })
        await expect(send(maximum + 1)).rejects.toMatchObject({
          code: 'MESSAGE_TOO_LARGE',
        })
        await expect(send(MAX_DIRECT_BYTES + 1)).rejects.toMatchObject({
          code: 'MESSAGE_TOO_LARGE',
        })
        expect(fixture.submit).toHaveBeenCalledOnce()
        expect(maximum).toBe(3_931_329)
      } finally {
        await fixture.close()
      }
    },
    20_000,
  )

  it('honors a tighter negotiated frame budget independently of the print submission cap', async () => {
    const fixture = await host({
      limits: { maxMessageBytes: 2048 },
      websocket: true,
    })
    try {
      const client = fixture.client()
      await expect(client.printHTML('x'.repeat(1000))).resolves.toMatchObject({
        id: job.id,
      })
      await expect(client.printHTML('x'.repeat(2048))).rejects.toMatchObject({
        code: 'MESSAGE_TOO_LARGE',
      })
      expect(fixture.submit).toHaveBeenCalledOnce()
      expect(client.state).toBe('ready')
    } finally {
      await fixture.close()
    }
  })
})

describe('shared print domain boundaries', () => {
  const document = {
    copies: 1,
    document: { pages: [{}] },
    idempotencyKey: 'k',
    input: {},
  }

  it.each([
    [0, 1, false],
    [1, 0, false],
    [1, 1, true],
    [100, 500, true],
    [101, 500, false],
    [100, 501, false],
    [Number.MAX_SAFE_INTEGER, 1, false],
  ] as const)(
    'validates copies=%s and pages=%s (accepted=%s)',
    (copies, pages, accepted) => {
      const input = {
        ...document,
        copies,
        document: { pages: Array.from({ length: pages }, () => ({})) },
      }
      const parse = () => parsePrintPayload(input, DEFAULT_PRINT_LIMITS)
      if (accepted) expect(parse()).toEqual(input)
      else
        expect(parse).toThrow(
          expect.objectContaining({ code: 'INVALID_PARAMS' }),
        )
    },
  )

  it.each([0, 1, 512, 513])(
    'keeps device selection separate at printer id length %s',
    (length) => {
      const printerId = 'p'.repeat(length)
      if (length === 0 || length > 512) {
        expect(() => decodeSubmission({ ...document, printerId })).toThrow()
      } else {
        expect(decodeSubmission({ ...document, printerId })).toEqual({
          ...document,
          printerId,
        })
      }
      expect(decodeSubmission(document)).toEqual(document)
      expect(() => parsePrintRequest({ ...document, printerId })).toThrow()
    },
  )

  it.each([
    ['canceled', true],
    ['failed', true],
    ['submitted', true],
    ['unknown', true],
    ['previewing', false],
    ['queued', false],
    ['rendering', false],
    ['submitting', false],
  ] as const)(
    'classifies %s consistently (terminal=%s)',
    (status, terminal) => {
      expect(isTerminalStatus(status)).toBe(terminal)
    },
  )
})

it.skipIf(!process.env.BRIDGE_SOAK)(
  'measures sustained binary submissions over local WebSocket',
  async () => {
    const fixture = await host({
      overrides: { 'print.jobs.submit': () => job },
      websocket: true,
    })
    const connections = 4
    const payloadBytes = 256 * 1024
    const payload = new Uint8Array(payloadBytes)
    const durationMs = 15_000
    try {
      const clients = Array.from({ length: connections }, () =>
        fixture.client(),
      )
      await Promise.all(clients.map((client) => client.connect()))
      const start = performance.now()
      const results = await Promise.all(
        clients.map(async (client) => {
          let submissions = 0
          while (performance.now() - start < durationMs) {
            await client.printPDF(payload)
            submissions++
          }
          return submissions
        }),
      )
      const completed = results.reduce((total, count) => total + count, 0)
      const elapsedMs = performance.now() - start
      console.log(
        'bridge-binary-soak',
        JSON.stringify({
          completed,
          connections: fixture.server.connectionCount,
          elapsedMs,
          payloadBytes,
          rawMiBPerSecond:
            (completed * payloadBytes * 1000) / elapsedMs / 2 ** 20,
          submissionsPerSecond: (completed * 1000) / elapsedMs,
        }),
      )
      expect(results.every((count) => count > 0)).toBe(true)
      expect(fixture.server.connectionCount).toBe(connections)
    } finally {
      await fixture.close()
    }
  },
  60_000,
)

it.skipIf(!process.env.BRIDGE_SOAK)(
  'measures sustained SDK traffic over local WebSocket',
  async () => {
    const fixture = await host({ websocket: true })
    try {
      const clients = Array.from({ length: 100 }, () => fixture.client())
      for (const client of clients) await client.connect()
      const calls = [
        (client: PrintClient) => client.jobs.get('job'),
        (client: PrintClient) => client.jobs.list(),
        (client: PrintClient) => client.printers.list(),
      ] as const
      const durationMs = 30_000
      const workersPerMethod = 12
      const started = performance.now()
      let peakRss = process.memoryUsage.rss()
      const sampleLimit = 8192
      const samples: number[] = []
      let completed = 0
      let failures = 0
      const sampler = setInterval(() => {
        peakRss = Math.max(peakRss, process.memoryUsage.rss())
      }, 100)
      try {
        await Promise.all(
          calls.flatMap((call, method) =>
            Array.from({ length: workersPerMethod }, async (_, worker) => {
              let index = method * workersPerMethod + worker
              while (performance.now() - started < durationMs) {
                const requestStart = performance.now()
                try {
                  const client = clients[index % clients.length]
                  if (!client) throw new Error('Missing test client')
                  await call(client)
                  samples[completed % sampleLimit] =
                    performance.now() - requestStart
                  completed++
                } catch {
                  failures++
                }
                index += calls.length * workersPerMethod
              }
            }),
          ),
        )
      } finally {
        clearInterval(sampler)
      }
      const elapsedMs = performance.now() - started
      samples.sort((left, right) => left - right)
      console.log(
        'bridge-soak',
        JSON.stringify({
          completed,
          concurrentRequests: calls.length * workersPerMethod,
          connections: fixture.server.connectionCount,
          elapsedMs,
          failures,
          p50Ms: samples[Math.floor(samples.length * 0.5)],
          p95Ms: samples[Math.floor(samples.length * 0.95)],
          p99Ms: samples[Math.floor(samples.length * 0.99)],
          peakRssMiB: peakRss / 2 ** 20,
          requestsPerSecond: (completed * 1000) / elapsedMs,
          sampleCount: samples.length,
        }),
      )
      expect(failures).toBe(0)
      expect(completed).toBeGreaterThan(0)
      expect(fixture.server.connectionCount).toBe(100)
    } finally {
      await fixture.close()
    }
  },
  90_000,
)
