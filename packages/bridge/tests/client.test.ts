import { createLoopbackPair, ProtocolError, Server } from '@printstack/protocol'
import { describe, expect, it, vi } from 'vitest'

import type { PrintClientHandlers } from '../src/index'

import {
  createPrintClient,
  DEFAULT_URL,
  MAX_DIRECT_BYTES,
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

function setup(overrides: Partial<PrintClientHandlers> = {}) {
  const server = new Server({
    async authenticate(credentials) {
      expect(credentials).toEqual({ token: 'secret' })
      return { id: 'principal' }
    },
  })
  let pair = createLoopbackPair()
  const submit = vi.fn<PrintClientHandlers['client.submit']>(() => ({
    ...job,
    warnings: [],
  }))
  const cancel = vi.fn<PrintClientHandlers['client.cancel']>(() => ({
    ...job,
    status: 'canceled',
    warnings: [],
  }))
  registerPrintClient(server, {
    'client.cancel': cancel,
    'client.get': () => ({ ...job, warnings: [] }),
    'client.list': () => [],
    'client.pair': () => ({ token: 'secret' }),
    'client.printers': () => [],
    'client.submit': submit,
    ...overrides,
  })
  const client = createPrintClient({
    async open() {
      // 回环传输一次性使用，断开后由下一次建连创建新 pair。
      pair = createLoopbackPair()
      server.acceptConnection(pair.server)
      return pair.client
    },
    storage: null,
  })
  return {
    cancel,
    client,
    close() {
      client.dispose()
      server.close()
    },
    get pair() {
      return pair
    },
    server,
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
    expect(DEFAULT_URL).toBe('ws://127.0.0.1:17890/v3')
    expect(printClientContract.id).toBe('client')
    expect(printClientContract.version).toBe(3)
    expect(Object.keys(printClientContract.methods)).toEqual([
      'client.cancel',
      'client.get',
      'client.list',
      'client.pair',
      'client.printers',
      'client.submit',
    ])
  })

  it('stops before pairing when disposed by a connecting subscriber', async () => {
    const pair = vi.fn(() => ({ token: 'secret' }))
    const fixture = setup({ 'client.pair': pair })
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
      'client.submit'() {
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
      'client.get': () => ({ ...job, id: '', warnings: [] }),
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
      'client.pair'({ code }) {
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
