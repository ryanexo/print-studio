import { describe, expect, it, vi } from 'vitest'

import type { DesktopServiceOptions, TrustRecord } from '../src/server.js'

import {
  parseResponse,
  PROTOCOL_VERSION,
  resolvePrintLimits,
} from '../src/index.js'
import { createDesktopService } from '../src/server.js'
import { createDesktopSession } from '../src/web.js'
import { memoryTransport } from './transport.js'

const origin = 'https://print.example.com'

/** 以真实会话和内存信任存储构造测试服务。 */
function makeService(override: Partial<DesktopServiceOptions> = {}) {
  const trusts = new Map<string, TrustRecord>()
  const add = vi.fn((origin: string, account: string) => {
    const record = { account, createdAt: Date.now(), id: 'trust-1', origin }
    trusts.set(record.id, record)
    return { record, token: 'stored-token' }
  })
  const service = createDesktopService({
    approve: async () => true,
    generatePairingCode: () => '123456',
    getJob: async () => null,
    listPrinters: () => [
      { description: '', displayName: 'Office', name: 'office' },
    ],
    service: { name: 'Test', version: '1.0.0' },
    submitJob: () => {
      throw new Error('Unexpected job')
    },
    trust: {
      add,
      authenticate(webOrigin, token) {
        const trust = trusts.get('trust-1')
        return trust?.origin === webOrigin && token === 'stored-token'
          ? trust
          : undefined
      },
      list: () => [...trusts.values()],
      remove(id) {
        trusts.delete(id)
      },
    },
    ...override,
  })
  const openTransport = vi.fn(async () => {
    const [browser, desktop] = memoryTransport()
    service.accept(origin, desktop)
    return browser
  })
  return { add, openTransport, service }
}

describe('desktop SDK over text transport', () => {
  it('reports failed credential persistence, keeps the current trust usable and isolates subscribers on disposal', async () => {
    const { openTransport, service } = makeService()
    const storageFailure = new Error('Storage unavailable')
    const observerFailure = new Error('Observer failed')
    const onError = vi.fn()
    const listener = vi.fn()
    const client = createDesktopSession({
      autoReconnect: false,
      credentials: {
        clear() {},
        read: () => undefined,
        write() {
          throw storageFailure
        },
      },
      onError,
      openTransport,
      url: 'memory',
    })
    try {
      client.subscribe(({ state }) => {
        if (state === 'disconnected') {
          throw observerFailure
        }
      })
      client.subscribe(listener)
      await client.connect()
      const { code } = service.createPairing()
      await expect(client.pair(code, 'Alice')).resolves.toEqual({
        persisted: false,
        trustId: 'trust-1',
      })
      expect(onError).toHaveBeenCalledWith(storageFailure)
      await expect(client.ping()).resolves.toBeGreaterThan(0)
      await client.reconnect()
      expect(client.getStatus()).toMatchObject({
        lastHeartbeat: null,
        state: 'connected',
      })
      await expect(client.listPrinters()).resolves.toMatchObject([
        { name: 'office' },
      ])
      expect(service.info().connections).toBe(1)
      client.dispose()
      expect(onError).toHaveBeenCalledWith(observerFailure)
      expect(listener).toHaveBeenLastCalledWith(
        expect.objectContaining({ state: 'disconnected' }),
      )
      expect(service.info().connections).toBe(0)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('does not create trust when an approval resolves after its session disconnected', async () => {
    let approvePairing: ((approved: boolean) => void) | undefined
    const approve = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          approvePairing = resolve
        }),
    )
    const { add, openTransport, service } = makeService({ approve })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const { code } = service.createPairing()
      const rejected = expect(client.pair(code)).rejects.toThrow(
        'Connection was disposed',
      )
      await vi.waitFor(() => expect(approve).toHaveBeenCalled())
      client.dispose()
      approvePairing?.(true)
      await rejected
      expect(add).not.toHaveBeenCalled()
      expect(service.info().trusts).toEqual([])
    } finally {
      approvePairing?.(false)
      client.dispose()
      service.close()
    }
  })

  it('enforces the connection limit and exposes the actual limit in isolated snapshots', async () => {
    const { openTransport, service } = makeService({
      limits: { maxConnections: 1 },
    })
    const first = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    const second = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await first.connect()
      const limits = first.getStatus().limits
      expect(limits?.maxConnections).toBe(1)
      if (limits) {
        limits.maxConnections = 99
      }
      expect(first.getStatus().limits?.maxConnections).toBe(1)
      await expect(second.connect()).rejects.toThrow()
      first.dispose()
      await second.connect()
      expect(second.getStatus().limits?.maxConnections).toBe(1)
    } finally {
      first.dispose()
      second.dispose()
      service.close()
    }
  })

  it('refreshes a changed host limit when querying remote status', async () => {
    let maxJobs = 500
    const { openTransport, service } = makeService({
      printLimits: () => resolvePrintLimits({ maxJobs }),
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      expect(client.getStatus().limits?.print?.maxJobs).toBe(500)
      const { code } = service.createPairing()
      await client.pair(code)
      maxJobs = 600
      await client.getRemoteStatus()
      expect(client.getStatus().limits?.print?.maxJobs).toBe(600)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('bounds pending operations across disconnected sessions', async () => {
    let release: (() => void) | undefined
    const listPrinters = vi.fn(
      () =>
        new Promise<[]>((resolve) => {
          release = () => resolve([])
        }),
    )
    const { openTransport, service } = makeService({
      limits: { maxInFlightRequests: 1 },
      listPrinters,
    })
    const first = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    const second = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await first.connect()
      const { code } = service.createPairing()
      await first.pair(code)
      const pending = expect(first.listPrinters()).rejects.toThrow()
      await vi.waitFor(() => expect(listPrinters).toHaveBeenCalled())
      first.dispose()
      await pending
      await expect(second.connect()).rejects.toThrow()
      release?.()
      await vi.waitFor(async () => {
        await second.connect()
        expect(second.getStatus().state).toBe('pairing-required')
      })
    } finally {
      release?.()
      first.dispose()
      second.dispose()
      service.close()
    }
  })

  it('supports synchronous calls on an in-memory transport at the in-flight limit', async () => {
    const { openTransport, service } = makeService({
      limits: { maxInFlightRequests: 1 },
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const { code } = service.createPairing()
      await client.pair(code)
      await expect(client.listPrinters()).resolves.toHaveLength(1)
      await expect(client.ping()).resolves.toBeGreaterThan(0)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('releases a request slot before delivering its response', async () => {
    const { service } = makeService({ limits: { maxInFlightRequests: 1 } })
    const [browser, desktop] = memoryTransport()
    const replies: string[] = []
    browser.subscribe({
      close() {},
      message(text) {
        const response = parseResponse(JSON.parse(text))
        replies.push(response.id)
        if (response.id === 'first') {
          browser.send(
            JSON.stringify({
              id: 'second',
              method: 'hello',
              params: { protocol: PROTOCOL_VERSION },
            }),
          )
        }
      },
    })
    try {
      service.accept(origin, desktop)
      browser.send(
        JSON.stringify({
          id: 'first',
          method: 'hello',
          params: { protocol: PROTOCOL_VERSION },
        }),
      )
      await vi.waitFor(() => expect(replies).toEqual(['first', 'second']))
    } finally {
      browser.close()
      service.close()
    }
  })

  it('honors the configured pairing attempt limit', async () => {
    const { openTransport, service } = makeService({
      limits: { maxPairingAttempts: 2 },
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const { code } = service.createPairing()
      await expect(client.pair('000000')).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      await expect(client.pair('000000')).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      await expect(client.pair(code)).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('allows an approval started near the authentication deadline to complete', async () => {
    vi.useFakeTimers()
    let approvePairing: ((approved: boolean) => void) | undefined
    const { openTransport, service } = makeService({
      approve: () =>
        new Promise<boolean>((resolve) => {
          approvePairing = resolve
        }),
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await vi.advanceTimersByTimeAsync(140_000)
      const { code } = service.createPairing()
      const pairing = client.pair(code)
      await vi.advanceTimersByTimeAsync(20_000)
      expect(client.getStatus().state).toBe('pairing-required')
      approvePairing?.(true)
      await expect(pairing).resolves.toMatchObject({ trustId: 'trust-1' })
    } finally {
      approvePairing?.(false)
      client.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

  it('times out even when a custom transport ignores abort and closes its late result', async () => {
    vi.useFakeTimers()
    const [transport, peer] = memoryTransport()
    const close = vi.spyOn(transport, 'close')
    let resolveTransport: ((value: typeof transport) => void) | undefined
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport: () =>
        new Promise((resolve) => {
          resolveTransport = resolve
        }),
      url: 'memory',
    })
    try {
      const opening = expect(client.connect()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(10_000)
      await opening
      resolveTransport?.(transport)
      await vi.waitFor(() => expect(close).toHaveBeenCalled())
    } finally {
      client.dispose()
      peer.close()
      vi.useRealTimers()
    }
  })

  it('uses configured local connection and request timeouts', async () => {
    vi.useFakeTimers()
    const { openTransport, service } = makeService({
      listPrinters: () => new Promise(() => {}),
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      timing: { requestTimeoutMs: 40 },
      url: 'memory',
    })
    const stalled = createDesktopSession({
      autoReconnect: false,
      openTransport: () => new Promise(() => {}),
      timing: { connectTimeoutMs: 25 },
      url: 'memory',
    })
    try {
      await client.connect()
      const { code } = service.createPairing()
      await client.pair(code)
      const request = expect(client.listPrinters()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(40)
      await request
      const opening = expect(stalled.connect()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(25)
      await opening
      expect(() =>
        createDesktopSession({
          openTransport: () => new Promise(() => {}),
          timing: { requestTimeoutMs: 0 },
          url: 'memory',
        }),
      ).toThrow(RangeError)
    } finally {
      client.dispose()
      stalled.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

  it('aborts a connection before discovery completes and cleans up the retry timer', async () => {
    vi.useFakeTimers()
    let connectionSignal: AbortSignal | undefined
    const openTransport = vi.fn(
      (signal: AbortSignal) =>
        new Promise<never>((_resolve, reject) => {
          connectionSignal = signal
          signal.addEventListener('abort', () => reject(signal.reason), {
            once: true,
          })
        }),
    )
    const client = createDesktopSession({ openTransport, url: 'memory' })
    try {
      const opening = expect(client.connect()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(10_000)
      await opening
      expect(connectionSignal?.aborted).toBe(true)
      expect(client.getStatus().state).toBe('disconnected')
      client.dispose()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      client.dispose()
      vi.useRealTimers()
    }
  })

  it('preserves a new connection started by an abort callback', async () => {
    vi.useFakeTimers()
    const { openTransport: openServiceTransport, service } = makeService()
    let replacement: Promise<void> | undefined
    let calls = 0
    const client = createDesktopSession({
      openTransport(signal) {
        calls += 1
        if (calls > 1) {
          return openServiceTransport()
        }
        return new Promise((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              replacement = client.connect()
              reject(signal.reason)
            },
            { once: true },
          )
        })
      },
      url: 'memory',
    })
    try {
      const opening = expect(client.connect()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(10_000)
      await opening
      await replacement
      expect(client.getStatus()).toMatchObject({
        lastError: null,
        state: 'pairing-required',
      })
      await vi.advanceTimersByTimeAsync(3000)
      expect(calls).toBe(2)
    } finally {
      client.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

  it('clears the error if an abort callback disposes the client', async () => {
    vi.useFakeTimers()
    const client = createDesktopSession({
      openTransport(signal) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              client.dispose()
              reject(signal.reason)
            },
            { once: true },
          )
        })
      },
      url: 'memory',
    })
    try {
      const opening = expect(client.connect()).rejects.toThrow(
        'Request timed out',
      )
      await vi.advanceTimersByTimeAsync(10_000)
      await opening
      expect(client.getStatus()).toMatchObject({
        lastError: null,
        state: 'disconnected',
      })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      client.dispose()
      vi.useRealTimers()
    }
  })
})
