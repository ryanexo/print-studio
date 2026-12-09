import type { ClientError, ProtocolErrorCode } from '@printstack/protocol'

import {
  Client,
  createLoopbackPair,
  ProtocolError,
  Server,
} from '@printstack/protocol'
import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import type {
  PrintClientErrorCode,
  PrintClientHandlers,
  PrintClientOptions,
} from '../src/index'

import {
  createPrintClient,
  DEFAULT_URL,
  desktopInfoContract,
  MAX_DIRECT_BYTES,
  pairingContract,
  PRINT_CLIENT_ERROR_CODES,
  printClientContract,
  PrintClientError,
  registerDesktopInfo,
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
  it('tests a separate connection without authorization or disturbing the active session', async () => {
    const pairing = vi.fn(() => ({ token: 'secret' }))
    const env = setup({ 'pairing.pair': pairing })
    try {
      const states: string[] = []
      env.client.on('state.changed', (state) => states.push(state))
      await env.client.test()
      expect(env.client.state).toBe('disconnected')
      expect(states).toEqual([])
      expect(pairing).not.toHaveBeenCalled()
      expect(env.server.connectionCount).toBe(0)
      await env.client.pair()
      expect(pairing).toHaveBeenCalledTimes(1)
      const before = states.slice()
      await env.client.test()
      expect(env.client.state).toBe('ready')
      expect(states).toEqual(before)
      expect(env.server.connectionCount).toBe(1)
      await expect(env.client.printers.list()).resolves.toEqual([])
    } finally {
      env.close()
    }
  })

  it('reads desktop information before authentication without starting the print session', async () => {
    const pairing = vi.fn(() => ({ token: 'secret' }))
    const storage = {
      getItem: vi.fn(() => null),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    }
    const env = setup({ 'pairing.pair': pairing }, { storage })
    const pairingMode = vi.fn(() => 'code' as const)
    registerDesktopInfo(env.server, { pairingMode })
    try {
      const stateChanged = vi.fn()
      env.client.on('state.changed', stateChanged)
      expect(storage.getItem).not.toHaveBeenCalled()
      const info = await env.client.getDesktopInfo(['pairingMode'])
      expectTypeOf(info.pairingMode).toEqualTypeOf<
        'approval' | 'code' | undefined
      >()
      expect(info).toEqual({ pairingMode: 'code' })
      expect(pairing).not.toHaveBeenCalled()
      expect(storage.getItem).not.toHaveBeenCalled()
      expect(storage.setItem).not.toHaveBeenCalled()
      expect(stateChanged).not.toHaveBeenCalled()
      expect(env.client.state).toBe('disconnected')
      expect(env.server.connectionCount).toBe(0)

      expect(env.opens).toBe(1)
      await expect(env.client.connect()).resolves.toBe('authorization-required')
      await expect(env.client.getDesktopInfo(['pairingMode'])).resolves.toEqual(
        { pairingMode: 'code' },
      )
      expect(env.opens).toBe(2)
      await env.client.pair()
      await expect(env.client.getDesktopInfo(['pairingMode'])).resolves.toEqual(
        {
          pairingMode: 'code',
        },
      )
      expect(env.opens).toBe(2)
      expect(env.client.state).toBe('ready')
      expect(env.server.connectionCount).toBe(1)
    } finally {
      env.close()
    }
  })

  it('never replaces a borrowed connection on a missing method, timeout or cancellation', async () => {
    const missing = setup()
    const env = setup()
    const entered = Promise.withResolvers<void>()
    const aborted = vi.fn()
    env.server.registerExtension(desktopInfoContract, {
      'desktop-info.get': (_params, { signal }) =>
        new Promise((resolve) => {
          entered.resolve()
          signal.addEventListener(
            'abort',
            () => {
              aborted()
              resolve({})
            },
            { once: true },
          )
        }),
    })
    try {
      await missing.client.pair()
      await expect(
        missing.client.getDesktopInfo(['pairingMode']),
      ).rejects.toMatchObject({ code: 'METHOD_NOT_FOUND' })
      expect(missing.opens).toBe(1)
      await env.client.pair()
      const controller = new AbortController()
      const query = env.client.getDesktopInfo(['pairingMode'], {
        signal: controller.signal,
      })
      await entered.promise
      controller.abort()
      await expect(query).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
      await expect(
        env.client.getDesktopInfo(['pairingMode'], { timeoutMs: 10 }),
      ).rejects.toMatchObject({ code: 'REQUEST_TIMEOUT' })
      await expect(
        env.client.getDesktopInfo(['pairingMode'], { timeoutMs: 0 }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      await expect(env.client.printers.list()).resolves.toEqual([])
      expect(aborted).toHaveBeenCalledTimes(2)
      expect(env.opens).toBe(1)
    } finally {
      env.close()
      missing.close()
    }
  })

  it('gives a temporary connection and its info request separate timeout budgets', async () => {
    vi.useFakeTimers()
    const later = () => new Promise<void>((resolve) => setTimeout(resolve, 70))
    const server = new Server({ allowUnauthenticated: true })
    server.registerExtension(desktopInfoContract, {
      'desktop-info.get': async () => {
        await later()
        return { pairingMode: 'code' }
      },
    })
    const client = createPrintClient({
      async open() {
        await later()
        const link = createLoopbackPair()
        server.acceptConnection(link.server)
        return link.client
      },
    })
    try {
      const read = client.getDesktopInfo(['pairingMode'], { timeoutMs: 100 })
      await vi.advanceTimersByTimeAsync(140)
      await expect(read).resolves.toEqual({ pairingMode: 'code' })
      expect(server.connectionCount).toBe(0)
    } finally {
      client.dispose()
      server.close()
      vi.useRealTimers()
    }
  })

  it('only runs registered readers for requested keys and bounds each batch', async () => {
    const env = setup()
    const pairingMode = vi.fn(() => 'approval' as const)
    const privateField = vi.fn(() => 'secret')
    const readers = { pairingMode, privateField }
    registerDesktopInfo(env.server, readers)
    const protocol = new Client({
      extensions: [desktopInfoContract],
      async open() {
        const transport = createLoopbackPair()
        env.server.acceptConnection(transport.server)
        return transport.client
      },
    })
    const get = (keys: string[]) =>
      protocol.request('desktop-info.get', { keys })
    try {
      await protocol.connect()
      await expect(get(['privateField', 'constructor'])).resolves.toEqual({})
      expect(pairingMode).not.toHaveBeenCalled()
      await expect(get(['pairingMode', 'privateField'])).resolves.toEqual({
        pairingMode: 'approval',
      })
      expect(pairingMode).toHaveBeenCalledOnce()
      expect(privateField).not.toHaveBeenCalled()
      for (const keys of [
        [],
        ['pairingMode', 'pairingMode'],
        ['x'.repeat(65)],
        Array.from({ length: 33 }, (_, index) => `key${index}`),
      ]) {
        await expect(get(keys)).rejects.toMatchObject({
          code: 'INVALID_PARAMS',
        })
      }
      expect(pairingMode).toHaveBeenCalledOnce()
    } finally {
      protocol.close()
      env.close()
    }
  })

  it('validates known result fields and ignores unknown fields', () => {
    const { result } = desktopInfoContract.methods['desktop-info.get']
    expect(result.decode({ futureField: true, pairingMode: 'code' })).toEqual({
      pairingMode: 'code',
    })
    expect(() => result.decode({ pairingMode: 'unspecified' })).toThrowError(
      ProtocolError,
    )
  })

  it('distinguishes missing information from unavailable query support', async () => {
    const unsupported = setup()
    const supported = setup()
    registerDesktopInfo(supported.server, {})
    try {
      await expect(
        unsupported.client.getDesktopInfo(['pairingMode']),
      ).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      await expect(
        supported.client.getDesktopInfo(['pairingMode']),
      ).resolves.toEqual({})
      expect(unsupported.server.connectionCount).toBe(0)
      expect(supported.server.connectionCount).toBe(0)
    } finally {
      supported.close()
      unsupported.close()
    }
  })

  it('rejects a test when the print extension is unavailable', async () => {
    const server = new Server({ allowUnauthenticated: true })
    const client = createPrintClient({
      open: async () => {
        const pair = createLoopbackPair()
        server.acceptConnection(pair.server)
        return pair.client
      },
    })
    try {
      await expect(client.test()).rejects.toMatchObject({
        code: 'PROTOCOL_MISMATCH',
      })
      expect(server.connectionCount).toBe(0)
    } finally {
      client.dispose()
      server.close()
    }
  })

  it('closes the temporary transport when handshake times out', async () => {
    const pair = createLoopbackPair()
    const close = vi.fn(pair.client.close)
    const client = createPrintClient({
      open: async () => ({ ...pair.client, close }),
    })
    try {
      await expect(client.test({ timeoutMs: 5 })).rejects.toMatchObject({
        code: 'REQUEST_TIMEOUT',
      })
      expect(close).toHaveBeenCalledTimes(1)
      expect(client.state).toBe('disconnected')
    } finally {
      client.dispose()
      pair.disconnect()
    }
  })

  it('reports test failures, cancellation, timeout and disposal', async () => {
    const env = setup()
    try {
      env.setAvailable(false)
      await expect(env.client.test()).rejects.toMatchObject({
        code: 'CONNECT_FAILED',
      })
      await expect(env.client.test({ timeoutMs: 0 })).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
      })
    } finally {
      env.close()
    }
    const client = createPrintClient({ open: () => new Promise(() => {}) })
    try {
      const controller = new AbortController()
      const cancelled = client.test({ signal: controller.signal })
      controller.abort()
      await expect(cancelled).rejects.toMatchObject({
        code: 'REQUEST_CANCELLED',
      })
      await expect(client.test({ timeoutMs: 5 })).rejects.toMatchObject({
        code: 'REQUEST_TIMEOUT',
      })
      const pending = client.test()
      client.dispose()
      await expect(pending).rejects.toMatchObject({ code: 'CLOSED' })
      await expect(client.test()).rejects.toMatchObject({ code: 'CLOSED' })
    } finally {
      client.dispose()
    }
  })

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

  it('stops before pairing when disposed by a connecting event listener', async () => {
    const pair = vi.fn(() => ({ token: 'secret' }))
    const fixture = setup({ 'pairing.pair': pair })
    try {
      fixture.client.on('state.changed', (state) => {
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
      await fixture.client.pair()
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
      await fixture.client.pair()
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
      await fixture.client.pair()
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
      await fixture.client.pair()
      await expect(fixture.client.jobs.get(job.id)).rejects.toMatchObject({
        code: 'INTERNAL_ERROR',
      })
    } finally {
      fixture.close()
    }
  })

  it('exposes a finite typed set of known error codes', () => {
    expectTypeOf<
      PrintClientError['code']
    >().toEqualTypeOf<PrintClientErrorCode>()
    expectTypeOf<
      ClientError['code'] | ProtocolErrorCode
    >().toExtend<PrintClientErrorCode>()
    expectTypeOf<'UNRECOGNIZED'>().not.toExtend<PrintClientErrorCode>()
    expect(new Set(PRINT_CLIENT_ERROR_CODES).size).toBe(
      PRINT_CLIENT_ERROR_CODES.length,
    )
    expect(Object.isFrozen(PRINT_CLIENT_ERROR_CODES)).toBe(true)
  })

  it('classifies opener errors as connection failures and preserves their cause', async () => {
    const cause = new Error('socket unavailable')
    const client = createPrintClient({
      open: () => Promise.reject(cause),
      storage: null,
    })
    try {
      await expect(client.connect()).rejects.toMatchObject({
        cause,
        code: 'CONNECT_FAILED',
        message: 'socket unavailable',
        name: 'PrintClientError',
      })
      client.disconnect()
      await expect(
        client.printHTML('test', { idempotencyKey: 'retry' }),
      ).rejects.toMatchObject({
        cause: expect.objectContaining({ cause, code: 'CONNECT_FAILED' }),
        code: 'CONNECT_FAILED',
        idempotencyKey: 'retry',
        name: 'PrintClientError',
      })
    } finally {
      client.dispose()
    }
  })

  it('normalizes unknown server codes while preserving the original error', async () => {
    const fixture = setup({
      'print.jobs.get'() {
        throw new ProtocolError(
          'FUTURE_DESKTOP_ERROR',
          'Desktop detail',
          250,
          true,
        )
      },
      'print.jobs.submit'() {
        throw new ProtocolError(
          'FUTURE_DESKTOP_ERROR',
          'Desktop detail',
          250,
          true,
        )
      },
    })
    try {
      await fixture.client.pair()
      await expect(fixture.client.jobs.get(job.id)).rejects.toMatchObject({
        cause: expect.objectContaining({ code: 'FUTURE_DESKTOP_ERROR' }),
        code: 'INTERNAL_ERROR',
        name: 'PrintClientError',
      })
      await expect(
        fixture.client.printHTML('test', { idempotencyKey: 'future' }),
      ).rejects.toMatchObject({
        code: 'INTERNAL_ERROR',
        idempotencyKey: 'future',
        name: 'PrintClientError',
        protocolCode: 'FUTURE_DESKTOP_ERROR',
        retryable: true,
        retryAfterMs: 250,
      })
    } finally {
      fixture.close()
    }
  })

  it('preserves known server codes including printer selection outcomes', async () => {
    const fixture = setup({
      'print.jobs.submit'() {
        throw new ProtocolError('PRINTER_SELECTION_CANCELLED')
      },
      'print.printers.list'() {
        throw new ProtocolError('PRINTER_UNAVAILABLE')
      },
    })
    try {
      await fixture.client.pair()
      await expect(
        fixture.client.printHTML('test', { idempotencyKey: 'cancelled' }),
      ).rejects.toMatchObject({
        code: 'PRINTER_SELECTION_CANCELLED',
        idempotencyKey: 'cancelled',
      })
      await expect(fixture.client.printers.list()).rejects.toMatchObject({
        code: 'PRINTER_UNAVAILABLE',
      })
    } finally {
      fixture.close()
    }
  })

  it('classifies client initialization and wait setup failures', async () => {
    expect(() => createPrintClient({ maxSendBufferBytes: 0 })).toThrowError(
      expect.objectContaining({
        cause: expect.any(RangeError),
        code: 'INVALID_PARAMS',
        name: 'PrintClientError',
      }),
    )
    const fixture = setup()
    const cause = new Error('wait setup failed')
    const options = {
      get intervalMs(): number {
        throw cause
      },
    }
    try {
      await expect(
        fixture.client.jobs.wait(job.id, options),
      ).rejects.toMatchObject({
        cause,
        code: 'INTERNAL_ERROR',
        name: 'PrintClientError',
      })
      await expect(
        fixture.client.jobs.wait(job.id, { intervalMs: 0 }),
      ).rejects.toMatchObject({
        code: 'INVALID_PARAMS',
        name: 'PrintClientError',
      })
    } finally {
      fixture.close()
    }
  })

  it('wraps failures while preparing convenience print options', async () => {
    const fixture = setup()
    const cause = new Error('invalid option accessor')
    const options = {
      get copies(): number {
        throw cause
      },
    }
    try {
      await expect(
        fixture.client.printHTML('test', options),
      ).rejects.toMatchObject({
        cause,
        code: 'INTERNAL_ERROR',
        name: 'PrintClientError',
      })
      await expect(
        fixture.client.printPDF(new Uint8Array(), options),
      ).rejects.toMatchObject({ cause, code: 'INTERNAL_ERROR' })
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
      await expect(client.connect()).resolves.toBe('authorization-required')
      await expect(client.pair()).rejects.toMatchObject({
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

describe('print client extensions', () => {
  function requireCode({
    code,
  }: Parameters<PrintClientHandlers['pairing.pair']>[0]) {
    if (code === undefined) throw new ProtocolError('PAIRING_CODE_REQUIRED')
    if (code !== '135790') throw new ProtocolError('PAIRING_INVALID')
    return { token: 'secret' }
  }

  it('silently restores a saved authorization in a new client', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, value),
    }
    const approve = vi.fn(() => ({ token: 'secret' }))
    const first = setup({ 'pairing.pair': approve }, { storage })
    try {
      await first.client.pair()
    } finally {
      first.close()
    }
    const fresh = setup({ 'pairing.pair': approve }, { storage })
    try {
      await expect(fresh.client.connect()).resolves.toBe('ready')
      await expect(fresh.client.printers.list()).resolves.toEqual([])
      expect(fresh.opens).toBe(1)
      fresh.setValid(false)
      fresh.client.disconnect()
      await expect(fresh.client.connect()).resolves.toBe(
        'authorization-required',
      )
      expect(values.size).toBe(0)
      expect(approve).toHaveBeenCalledOnce()
    } finally {
      fresh.close()
    }
  })

  it('does not request authorization from connect or business calls', async () => {
    const approve = vi.fn(requireCode)
    const fixture = setup({ 'pairing.pair': approve })
    const { client } = fixture
    try {
      await expect(client.printers.list()).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      })
      await expect(client.connect()).resolves.toBe('authorization-required')
      await expect(client.printHTML('<p>Test</p>')).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      })
      expect(approve).not.toHaveBeenCalled()
      expect(fixture.submit).not.toHaveBeenCalled()
      expect(fixture.opens).toBe(1)
    } finally {
      fixture.close()
    }
  })

  it('does not await state listeners and supports unsubscribe', async () => {
    const fixture = setup()
    const { client } = fixture
    const rejected = Promise.withResolvers<void>()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const removed = vi.fn()
    const states = vi.fn()
    client.on('state.changed', removed)()
    client.on('state.changed', (state) => {
      if (state === 'authorization-required') return rejected.promise
    })
    client.on('state.changed', states)
    try {
      await expect(client.connect()).resolves.toBe('authorization-required')
      expect(states.mock.calls).toEqual([
        ['connecting'],
        ['authorization-required'],
      ])
      expect(removed).not.toHaveBeenCalled()
      const error = new Error('Listener failed')
      rejected.reject(error)
      await Promise.resolve()
      expect(log).toHaveBeenCalledWith(error)
      await client.pair()
      expect(states).toHaveBeenLastCalledWith('ready')
    } finally {
      fixture.close()
      log.mockRestore()
    }
  })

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

  it('aborts a slow PDF read without waiting for bytes or opening a transport', async () => {
    const f = setup()
    const data = Promise.withResolvers<ArrayBuffer>()
    const pdf = new Blob(['x'])
    const read = vi.spyOn(pdf, 'arrayBuffer').mockReturnValue(data.promise)
    const controller = new AbortController()
    try {
      const pending = f.client.printPDF(pdf, {
        idempotencyKey: 'pdf',
        signal: controller.signal,
      })
      expect(read).toHaveBeenCalledOnce()
      controller.abort()
      await expect(pending).rejects.toMatchObject({
        code: 'REQUEST_CANCELLED',
        idempotencyKey: 'pdf',
      })
      expect(f.opens).toBe(0)
    } finally {
      data.resolve(new ArrayBuffer(1))
      f.close()
    }
  })

  it('cancels only the in-flight submission and preserves its recovery key', async () => {
    const entered = Promise.withResolvers<void>()
    const stopped = Promise.withResolvers<void>()
    const f = setup({
      'print.jobs.submit': (_input, { signal }) =>
        new Promise((resolve) => {
          entered.resolve()
          signal.addEventListener(
            'abort',
            () => {
              stopped.resolve()
              resolve({ ...job, warnings: [] })
            },
            { once: true },
          )
        }),
    })
    try {
      await f.client.pair()
      const controller = new AbortController()
      const submission = f.client.printHTML('order', {
        idempotencyKey: 'order-1',
        signal: controller.signal,
      })
      await entered.promise
      controller.abort()
      await expect(submission).rejects.toMatchObject({
        code: 'REQUEST_CANCELLED',
        idempotencyKey: 'order-1',
      })
      await stopped.promise
      await expect(f.client.printers.list()).resolves.toEqual([])
      expect(f.opens).toBe(1)
    } finally {
      f.close()
    }
  })

  it('snapshots print settings before awaiting PDF blob bytes', async () => {
    const f = setup()
    try {
      await f.client.pair()
      const pdf = new Blob(['x'])
      const bytes = Promise.withResolvers<ArrayBuffer>()
      vi.spyOn(pdf, 'arrayBuffer').mockReturnValue(bytes.promise)
      const options = { pageRanges: [{ from: 1, to: 1 }] }
      const pending = f.client.printPDF(pdf, { options })
      options.pageRanges[0].to = 5
      bytes.resolve(new Uint8Array([1]).buffer)
      await pending
      expect(f.submit.mock.calls[0][0].options?.pageRanges).toEqual([
        { from: 1, to: 1 },
      ])
    } finally {
      f.close()
    }
  })

  it('takes the template snapshot before connecting and does not send signal on the wire', async () => {
    const f = setup()
    try {
      await f.client.pair()
      const input = { name: 'before' }
      const pending = f.client.print({
        document: { pages: [{}] },
        input,
        signal: new AbortController().signal,
      })
      input.name = 'after'
      await pending
      const [submitted] = f.submit.mock.calls[0]
      expect(submitted.input).toEqual({ name: 'before' })
      expect(submitted).not.toHaveProperty('signal')
    } finally {
      f.close()
    }
  })

  it('rejects an incompatible background handshake before announcing authorization', async () => {
    vi.useFakeTimers()
    const host = setup()
    const incompatible = new Server({ authenticate: () => ({ id: 'unused' }) })
    let target = host.server
    let link = createLoopbackPair()
    const client = createPrintClient({
      async open() {
        link = createLoopbackPair()
        target.acceptConnection(link.server)
        return link.client
      },
      storage: null,
    })
    try {
      await client.pair()
      const changed = vi.fn()
      client.on('state.changed', changed)
      target = incompatible
      link.disconnect()
      await vi.advanceTimersByTimeAsync(2000)
      expect(client.state).toBe('disconnected')
      expect(changed).not.toHaveBeenCalledWith('authorization-required')
      await expect(client.connect()).rejects.toMatchObject({
        code: 'PROTOCOL_MISMATCH',
      })
    } finally {
      client.dispose()
      incompatible.close()
      host.close()
      vi.useRealTimers()
    }
  })

  it('does not delete a replacement credential or silently change the active principal', async () => {
    let saved: null | string = 'old'
    let valid = 'old'
    const storage = {
      getItem: () => saved,
      removeItem: () => {
        saved = null
      },
      setItem: (_key: string, token: string) => {
        saved = token
      },
    }
    const host = new Server({
      authenticate(credentials) {
        if ((credentials as { token: string }).token !== valid)
          throw new ProtocolError('AUTHENTICATION_FAILED')
        return { id: valid }
      },
    })
    host.registerExtension(printClientContract, {
      'print.jobs.cancel': () => job,
      'print.jobs.get': () => job,
      'print.jobs.list': () => [],
      'print.jobs.submit': () => job,
      'print.printers.list': () => [],
    })
    host.registerExtension(pairingContract, {
      'pairing.pair': () => ({ token: valid }),
    })
    const options = {
      async open() {
        const link = createLoopbackPair()
        host.acceptConnection(link.server)
        return link.client
      },
      storage,
    }
    const first = createPrintClient(options)
    const other = createPrintClient(options)
    const fresh = createPrintClient(options)
    try {
      await expect(first.connect()).resolves.toBe('ready')
      first.disconnect()
      valid = 'new'
      await other.pair()
      expect(saved).toBe('new')
      await expect(first.printers.list()).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      })
      expect(saved).toBe('new')
      first.disconnect()
      await expect(first.connect()).resolves.toBe('authorization-required')
      await expect(fresh.connect()).resolves.toBe('ready')
    } finally {
      first.dispose()
      other.dispose()
      fresh.dispose()
      host.close()
    }
  })

  it('shares matching pair calls and rejects competing codes', async () => {
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const handled = vi.fn<PrintClientHandlers['pairing.pair']>(async () => {
      entered.resolve()
      await release.promise
      return { token: 'secret' }
    })
    const fixture = setup({ 'pairing.pair': handled })
    const { client } = fixture
    try {
      const connecting = client.connect()
      const pair = client.pair()
      await entered.promise
      await expect(connecting).resolves.toBe('authorization-required')
      const samePair = client.pair()
      await expect(client.pair('135790')).rejects.toMatchObject({
        code: 'PAIRING_IN_PROGRESS',
      })
      await expect(client.printers.list()).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      })
      release.resolve()
      await Promise.all([pair, samePair])
      expect(handled).toHaveBeenCalledOnce()
      expect(client.state).toBe('ready')
      expect(fixture.opens).toBe(1)
    } finally {
      release.resolve()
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
      await fixture.client.pair()
      fixture.setAvailable(false)
      fixture.pair.disconnect()
      expect(fixture.client.state).toBe('reconnecting')
      const waiting = expect(
        fixture.client.printers.list(),
      ).rejects.toMatchObject({ code: 'CONNECT_FAILED' })
      expect(fixture.opens).toBe(1)
      await vi.advanceTimersByTimeAsync(1000)
      await waiting
      expect(fixture.client.state).toBe('reconnecting')
      expect(fixture.opens).toBe(2)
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
    let saved: null | string = null
    const storage = {
      getItem: () => saved,
      removeItem: vi.fn(() => {
        saved = null
      }),
      setItem: (_key: string, value: string) => {
        saved = value
      },
    }
    const fixture = setup({ 'pairing.pair': approval }, { storage })
    try {
      await fixture.client.pair()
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
