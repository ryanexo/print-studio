import { createLoopbackPair, ProtocolError, Server } from '@printstack/protocol'
import { describe, expect, it, vi } from 'vitest'

import type { PrintClientHandlers, PrintClientOptions } from '../src/index'

import {
  createPrintClient,
  DEFAULT_URL,
  MAX_DIRECT_BYTES,
  pairingContract,
  printClientContract,
  registerPrintClient,
} from '../src/index'

const job = {
  createdAt: 1,
  id: 'job',
  printerName: 'printer',
  sequence: 1,
  source: 'web',
  status: 'queued',
  updatedAt: 1,
  warnings: [],
} as const

function setup(
  overrides: Partial<PrintClientHandlers> = {},
  options: Omit<PrintClientOptions, 'open'> = {},
) {
  let available = true
  let valid = true
  let opens = 0
  const server = new Server({
    async authenticate(credentials) {
      expect(credentials).toEqual({ token: 'secret' })
      if (!valid) throw new ProtocolError('AUTHENTICATION_FAILED')
      return { id: 'principal' }
    },
  })
  let pair = createLoopbackPair()
  const submit = vi.fn<PrintClientHandlers['print.jobs.submit']>(() => ({
    ...job,
    warnings: [],
  }))
  const cancel = vi.fn<PrintClientHandlers['print.jobs.cancel']>(() => ({
    ...job,
    status: 'canceled',
    warnings: [],
  }))
  registerPrintClient(server, {
    'pairing.pair': () => ({ token: 'secret' }),
    'print.jobs.cancel': cancel,
    'print.jobs.get': () => ({ ...job, warnings: [] }),
    'print.jobs.list': () => [],
    'print.jobs.submit': submit,
    'print.printers.list': () => [],
    ...overrides,
  })
  const client = createPrintClient({
    async open() {
      opens++
      if (!available) throw new Error('Test service unavailable')
      // 回环传输一次性使用，断开后由下一次建连创建新 pair。
      pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    },
    storage: null,
    ...options,
  })
  return {
    cancel,
    client,
    close() {
      client.dispose()
      server.close()
    },
    get opens() {
      return opens
    },
    get pair() {
      return pair
    },
    server,
    setAvailable(value: boolean) {
      available = value
    },
    setValid(value: boolean) {
      valid = value
    },
    submit,
  }
}

describe('print client SDK', () => {
  it('enforces the SDK send buffer budget through a custom opener', async () => {
    const pair = createLoopbackPair()
    const send = vi.fn(pair.client.send)
    const close = vi.fn(pair.client.close)
    const bufferedBytes = vi.fn(() => 512)
    const client = createPrintClient({
      maxSendBufferBytes: 512,
      open: async () => ({ ...pair.client, bufferedBytes, close, send }),
      storage: null,
    })
    try {
      await expect(client.connect()).rejects.toMatchObject({ code: 'CLOSED' })
      expect(bufferedBytes).toHaveBeenCalledOnce()
      expect(send).not.toHaveBeenCalled()
      expect(close).toHaveBeenCalledExactlyOnceWith({
        kind: 'policy',
        message: 'send buffer limit',
      })
    } finally {
      client.dispose()
    }
  })

  it('declares the client extension and its wire methods', () => {
    expect(DEFAULT_URL).toBe('ws://127.0.0.1:17890/v1')
    expect(printClientContract.id).toBe('print')
    expect(Object.keys(pairingContract.methods)).toEqual(['pairing.pair'])
    expect(printClientContract.version).toBe(1)
    expect(Object.keys(printClientContract.methods)).toEqual([
      'print.jobs.cancel',
      'print.jobs.get',
      'print.jobs.list',
      'print.jobs.submit',
      'print.printers.list',
    ])
  })

  it('stops before pairing when disposed by a connecting subscriber', async () => {
    const pair = vi.fn(() => ({ token: 'secret' }))
    const fixture = setup({ 'pairing.pair': pair })
    try {
      fixture.client.subscribe((state) => {
        if (state === 'connecting') fixture.client.dispose()
      })
      await expect(fixture.client.connect()).rejects.toMatchObject({
        code: 'CLOSED',
      })
      expect(fixture.client.state).toBe('disconnected')
      expect(pair).not.toHaveBeenCalled()
    } finally {
      fixture.close()
    }
  })

  it('negotiates, authenticates and validates encoded HTML and PDF', async () => {
    const fixture = setup()
    const { client, submit } = fixture
    try {
      await expect(
        client.printHTML('<p>订单</p>', { idempotencyKey: 'html' }),
      ).resolves.toMatchObject({ id: job.id })
      expect(submit.mock.calls[0][0]).toMatchObject({
        content: {
          data: Buffer.from('<p>订单</p>').toString('base64'),
          type: 'html',
        },
        idempotencyKey: 'html',
      })
      await client.printPDF(new Uint8Array([37, 80, 68, 70]))
      expect(submit.mock.calls[1][0]).toMatchObject({
        content: { data: 'JVBERg==', type: 'pdf' },
      })
      await expect(client.printHTML('x', { copies: 0 })).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
      })
      await expect(
        client.printPDF(new Uint8Array(MAX_DIRECT_BYTES + 1)),
      ).rejects.toMatchObject({ code: 'MESSAGE_TOO_LARGE' })
      expect(submit).toHaveBeenCalledTimes(2)
      await expect(client.jobs.cancel(job.id)).resolves.toMatchObject({
        status: 'canceled',
      })
    } finally {
      fixture.close()
    }
  })

  it('bounds waits and aborts polling without canceling the desktop task', async () => {
    const fixture = setup()
    try {
      await fixture.client.connect()
      await expect(
        fixture.client.jobs.wait(job.id, { timeoutMs: 20 }),
      ).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
      const abort = new AbortController()
      const waiting = fixture.client.jobs.wait(job.id, { signal: abort.signal })
      abort.abort()
      await expect(waiting).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
      expect(fixture.cancel).not.toHaveBeenCalled()
    } finally {
      fixture.close()
    }
  })

  it('exposes an unknown submission key after a disconnect without retransmission', async () => {
    const fixture = setup({
      'print.jobs.submit'() {
        fixture.pair.disconnect()
        return { ...job, warnings: [] }
      },
    })
    try {
      await expect(
        fixture.client.printHTML('<p>text</p>'),
      ).rejects.toMatchObject({
        code: 'CLOSED',
        idempotencyKey: expect.any(String),
      })
    } finally {
      fixture.close()
    }
  })

  it('surfaces invalid handler results as errors', async () => {
    const fixture = setup({
      'print.jobs.get': () => ({ ...job, id: '', warnings: [] }),
    })
    try {
      await expect(fixture.client.jobs.get(job.id)).rejects.toMatchObject({
        code: 'INTERNAL_ERROR',
      })
    } finally {
      fixture.close()
    }
  })

  it('pairs explicitly with a one-time code when the desktop requires it', async () => {
    const fixture = setup({
      'pairing.pair'({ code }) {
        if (code === undefined) {
          throw new ProtocolError('PAIRING_CODE_REQUIRED')
        }
        if (code !== '135790') {
          throw new ProtocolError('PAIRING_INVALID')
        }
        return { token: 'secret' }
      },
    })
    try {
      const { client } = fixture
      await expect(client.connect()).rejects.toMatchObject({
        code: 'PAIRING_CODE_REQUIRED',
      })
      expect(client.state).toBe('authorization-required')
      await expect(client.pair('12345')).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      await expect(client.pair('000001')).rejects.toMatchObject({
        code: 'PAIRING_INVALID',
      })
      await client.pair('135790')
      expect(client.state).toBe('ready')
      await expect(client.jobs.get(job.id)).resolves.toMatchObject({
        id: job.id,
      })
    } finally {
      fixture.close()
    }
  })
})

describe('print session recovery', () => {
  it('does not reconnect to submit when PDF encoding completes after disconnect', async () => {
    const fixture = setup()
    const bytes = Promise.withResolvers<ArrayBuffer>()
    const pdf = new Blob(['PDF'])
    const read = vi.spyOn(pdf, 'arrayBuffer').mockReturnValue(bytes.promise)
    try {
      const pending = expect(
        fixture.client.printPDF(pdf, { idempotencyKey: 'pending-pdf' }),
      ).rejects.toMatchObject({
        code: 'CLOSED',
        idempotencyKey: 'pending-pdf',
      })
      expect(read).toHaveBeenCalledOnce()
      fixture.client.disconnect()
      bytes.resolve(new TextEncoder().encode('PDF').buffer)
      await pending
      expect(fixture.opens).toBe(0)
    } finally {
      fixture.close()
    }
  })

  it('delivers the explicit code after the pending implicit attempt fails', async () => {
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const handled = vi.fn<PrintClientHandlers['pairing.pair']>(
      async ({ code }) => {
        if (!code) {
          entered.resolve()
          await release.promise
          throw new ProtocolError('PAIRING_CODE_REQUIRED')
        }
        expect(code).toBe('135790')
        return { token: 'secret' }
      },
    )
    const fixture = setup({ 'pairing.pair': handled })
    const { client } = fixture
    try {
      const connect = expect(client.connect()).rejects.toMatchObject({
        code: 'PAIRING_CODE_REQUIRED',
      })
      await entered.promise
      const pair = client.pair('135790')
      const sameCode = client.pair('135790')
      await expect(client.pair('123456')).rejects.toMatchObject({
        code: 'PAIRING_IN_PROGRESS',
      })
      expect(handled).toHaveBeenCalledTimes(1)
      release.resolve()
      await Promise.all([connect, pair, sameCode])
      expect(handled.mock.calls.map(([request]) => request.code)).toEqual([
        undefined,
        '135790',
      ])
      expect(client.state).toBe('ready')
      expect(fixture.opens).toBe(1)
    } finally {
      release.resolve()
      fixture.close()
    }
  })

  it('prioritizes explicit pairing during the shared handshake', async () => {
    const handled = vi.fn<PrintClientHandlers['pairing.pair']>(({ code }) => {
      expect(code).toBe('135790')
      return { token: 'secret' }
    })
    const fixture = setup({ 'pairing.pair': handled })
    try {
      await Promise.all([
        fixture.client.connect(),
        fixture.client.pair('135790'),
        fixture.client.printers.list(),
      ])
      expect(handled).toHaveBeenCalledOnce()
      expect(fixture.opens).toBe(1)
    } finally {
      fixture.close()
    }
  })

  it('does not dispatch a queued code after an explicit disconnect', async () => {
    const handled = vi.fn(() => ({ token: 'secret' }))
    const fixture = setup({ 'pairing.pair': handled })
    try {
      const pending = expect(
        fixture.client.pair('135790'),
      ).rejects.toMatchObject({ code: 'CLOSED' })
      fixture.client.disconnect()
      await pending
      expect(handled).not.toHaveBeenCalled()
      expect(fixture.opens).toBe(0)
      await fixture.client.pair('135790')
      expect(handled).toHaveBeenCalledOnce()
    } finally {
      fixture.close()
    }
  })

  it('preserves retry after an immediate business call fails and stops on manual disconnect', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const approval = vi.fn(() => ({ token: 'secret' }))
    const fixture = setup({ 'pairing.pair': approval })
    try {
      await fixture.client.connect()
      fixture.setAvailable(false)
      fixture.pair.disconnect()
      expect(fixture.client.state).toBe('reconnecting')
      await expect(fixture.client.printers.list()).rejects.toThrow(
        'Test service unavailable',
      )
      expect(fixture.client.state).toBe('reconnecting')
      fixture.setAvailable(true)
      await vi.advanceTimersByTimeAsync(2000)
      expect(fixture.client.state).toBe('ready')
      expect(fixture.opens).toBe(3)
      expect(approval).toHaveBeenCalledOnce()
      fixture.pair.disconnect()
      fixture.client.disconnect()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(fixture.client.state).toBe('disconnected')
      expect(fixture.opens).toBe(3)
    } finally {
      fixture.close()
      vi.useRealTimers()
    }
  })

  it('clears rejected credentials without prompting on reconnect', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const approval = vi.fn(() => ({ token: 'secret' }))
    const storage = {
      getItem: vi.fn(() => null),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    }
    const fixture = setup({ 'pairing.pair': approval }, { storage })
    try {
      await fixture.client.connect()
      fixture.setValid(false)
      fixture.pair.disconnect()
      await vi.advanceTimersByTimeAsync(1000)
      expect(fixture.client.state).toBe('authorization-required')
      expect(storage.removeItem).toHaveBeenCalledOnce()
      expect(approval).toHaveBeenCalledOnce()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(fixture.opens).toBe(2)
      fixture.setValid(true)
      await fixture.client.pair('135790')
      expect(approval).toHaveBeenCalledTimes(2)
      expect(fixture.client.state).toBe('ready')
    } finally {
      fixture.close()
      vi.useRealTimers()
    }
  })
})
