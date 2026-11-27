import { randomBytes } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

import type { PrintJob, PrintRequest, Response } from '../src/index.js'
import type { TextTransport } from '../src/rpc/transport.js'
import type { DesktopServiceOptions, TrustRecord } from '../src/server.js'

import { createBrowserPendingSubmissions } from '../src/adapters/browser/credentials.js'
import {
  parseRequest,
  parseResponse,
  PROTOCOL_VERSION,
  ProtocolError,
  resolvePrintLimits,
  resolveServiceLimits,
} from '../src/index.js'
import { TransportUnavailable } from '../src/sdk/client/errors.js'
import { createSubmissionRegistry } from '../src/sdk/server/submissions.js'
import { createDesktopService } from '../src/server.js'
import { createDesktopSession, DesktopClientError } from '../src/web.js'
import { memoryTransport } from './transport.js'

const origin = 'https://print.example.com'

/** 以原始信封调用服务，用于绕过 SDK 直接验证服务行为。 */
function createRawClient(transport: TextTransport) {
  const waiting = new Map<string, (response: Response) => void>()
  transport.subscribe({
    close() {
      for (const resolve of waiting.values()) {
        resolve({
          error: { code: 'INTERNAL_ERROR', message: 'Connection closed' },
          id: '',
          ok: false,
        })
      }
      waiting.clear()
    },
    message(text) {
      const response = parseResponse(JSON.parse(text))
      const resolve = waiting.get(response.id)
      waiting.delete(response.id)
      resolve?.(response)
    },
  })

  return (id: string, method: string, params: unknown = {}) => {
    return new Promise<Response>((resolve) => {
      waiting.set(id, resolve)
      transport.send(JSON.stringify({ id, method, params }))
    })
  }
}

/** 以真实会话和内存信任存储构造测试服务。 */
function makeService(override: Partial<DesktopServiceOptions> = {}) {
  const trusts = new Map<string, TrustRecord>()
  const tokens = new Map<string, string>()
  let nextTrust = 0
  const add = vi.fn((origin: string, account: string) => {
    nextTrust += 1
    const id = `trust-${nextTrust}`
    const token = nextTrust === 1 ? 'stored-token' : `stored-token-${nextTrust}`
    const record = { account, createdAt: Date.now(), id, origin }
    trusts.set(record.id, record)
    tokens.set(token, id)
    return { record, token }
  })
  const service = createDesktopService({
    approve: async () => true,
    generatePairingCode: () => '123456',
    generateSubmissionToken: () => randomBytes(32).toString('base64url'),
    getJob: async () => null,
    listPrinters: () => [
      {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'office',
      },
    ],
    service: { name: 'Test', version: '1.0.0' },
    submitJob: () => {
      throw new Error('Unexpected job')
    },
    trust: {
      add,
      authenticate(webOrigin, token) {
        const id = tokens.get(token)
        const trust = id === undefined ? undefined : trusts.get(id)
        return trust?.origin === webOrigin ? trust : undefined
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
  it('bounds reservations per trust and service and invalidates them on expiry or revocation', () => {
    let now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const submitJob = vi.fn(() => {
      throw new Error('Unexpected submission')
    })
    let nextToken = 0
    const submissions = createSubmissionRegistry(
      submitJob,
      () => `token-${++nextToken}`,
    )
    const request = {
      copies: 1,
      document: { pages: [{}] },
      input: {},
      printerName: 'office',
    }
    try {
      const token = submissions.reserve('first')
      for (let count = 1; count < 1024; count += 1) {
        submissions.reserve('first')
      }
      expect(() => submissions.reserve('first')).toThrow(
        expect.objectContaining({ code: 'SERVER_BUSY' }),
      )
      for (const trustId of ['second', 'third', 'fourth']) {
        for (let count = 0; count < 1024; count += 1) {
          submissions.reserve(trustId)
        }
      }
      expect(() => submissions.reserve('fifth')).toThrow(
        expect.objectContaining({ code: 'SERVER_BUSY' }),
      )
      now += 120_000
      expect(() => submissions.submit('first', token, request)).toThrow(
        expect.objectContaining({ code: 'SUBMISSION_TOKEN_INVALID' }),
      )
      expect(submissions.reserve('first')).toBeTruthy()
      const revoked = submissions.reserve('second')
      submissions.revoke('second')
      expect(() => submissions.submit('second', revoked, request)).toThrow(
        expect.objectContaining({ code: 'SUBMISSION_TOKEN_INVALID' }),
      )
      expect(submitJob).not.toHaveBeenCalled()
    } finally {
      submissions.clear()
      clock.mockRestore()
    }
  })

  it('rejects invalid and duplicate host tokens without replacing an active reservation', async () => {
    const onError = vi.fn()
    const generateSubmissionToken = vi
      .fn()
      .mockReturnValueOnce('shared')
      .mockReturnValueOnce('shared')
      .mockReturnValueOnce('x'.repeat(129))
      .mockReturnValueOnce('fresh')
    const { openTransport, service } = makeService({
      generateSubmissionToken,
      onError,
    })
    const request = createRawClient(await openTransport())
    try {
      await request('hello', 'hello', { protocol: PROTOCOL_VERSION })
      await request('pair', 'pair', {
        account: '',
        code: service.createPairing().code,
      })
      await expect(request('first', 'jobs.reserve')).resolves.toMatchObject({
        ok: true,
        result: { token: 'shared' },
      })
      for (const id of ['duplicate', 'invalid']) {
        await expect(request(id, 'jobs.reserve')).resolves.toMatchObject({
          error: { code: 'INTERNAL_ERROR', message: 'Request failed' },
        })
      }
      await expect(request('last', 'jobs.reserve')).resolves.toMatchObject({
        ok: true,
        result: { token: 'fresh' },
      })
      expect(onError).toHaveBeenCalledTimes(2)
    } finally {
      service.close()
    }
  })

  it('rejects forged submission tokens and isolates each issued token', async () => {
    const trusts = new Map<string, TrustRecord>()
    let nextTrust = 0
    let now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
    const trust: DesktopServiceOptions['trust'] = {
      add(webOrigin, account) {
        nextTrust += 1
        const id = `trust-${nextTrust}`
        const record = { account, createdAt: now, id, origin: webOrigin }
        trusts.set(id, record)
        return { record, token: `auth-${nextTrust}` }
      },
      authenticate(webOrigin, token) {
        const record = trusts.get(token.replace('auth-', 'trust-'))
        return record?.origin === webOrigin ? record : undefined
      },
      list: () => [...trusts.values()],
      remove(id) {
        trusts.delete(id)
      },
    }
    const job = {
      createdAt: 1,
      id: 'job-1',
      printerName: 'office',
      sequence: 1,
      source: 'web',
      status: 'queued' as const,
      updatedAt: 1,
      warnings: [],
    }
    let complete: ((value: typeof job) => void) | undefined
    const submitJob = vi.fn((_trustId: string, _request: PrintRequest) => {
      return new Promise<typeof job>((resolve) => {
        complete = resolve
      })
    })
    let { service } = makeService({ submitJob, trust })
    const [browser, desktop] = memoryTransport()
    const [otherBrowser, otherDesktop] = memoryTransport()
    service.accept(origin, desktop)
    service.accept(origin, otherDesktop)
    const send = createRawClient(browser)
    const other = createRawClient(otherBrowser)
    const request = {
      copies: 1,
      document: { pages: [{}] },
      input: { order: 1 },
      printerName: 'office',
    }
    try {
      await send('hello', 'hello', { protocol: PROTOCOL_VERSION })
      await expect(send('unauthorized', 'jobs.reserve')).resolves.toMatchObject(
        {
          error: { code: 'AUTHENTICATION_REQUIRED' },
        },
      )
      await send('pair', 'pair', {
        account: 'first',
        code: service.createPairing().code,
      })
      await other('hello', 'hello', { protocol: PROTOCOL_VERSION })
      await other('pair', 'pair', {
        account: 'second',
        code: service.createPairing().code,
      })
      const reserved = await send('reserve', 'jobs.reserve')
      if (!reserved.ok) {
        throw new Error('Could not reserve a submission')
      }
      const { token } = reserved.result as { token: string }
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)

      for (const forged of ['order-1', `${token.slice(0, -1)}!`]) {
        await expect(
          send(`forged-${forged}`, 'jobs.submit', { request, token: forged }),
        ).resolves.toMatchObject({
          error: { code: 'SUBMISSION_TOKEN_INVALID' },
        })
      }
      for (const options of [
        { scaleFactor: 125 },
        { pageParity: 'first' },
        { scaling: { mode: 'custom', percent: 201 } },
      ]) {
        await expect(
          send('invalid-settings', 'jobs.submit', {
            request: { ...request, options },
            token,
          }),
        ).resolves.toMatchObject({ error: { code: 'INVALID_PARAMS' } })
      }
      // 去重键属于请求体；顶层附带仍被拒绝。
      await expect(
        send('legacy-outer', 'jobs.submit', {
          idempotencyKey: 'order-1',
          request,
          token,
        }),
      ).resolves.toMatchObject({ error: { code: 'INVALID_PARAMS' } })
      await expect(
        other('cross-trust', 'jobs.submit', { request, token }),
      ).resolves.toMatchObject({ error: { code: 'SUBMISSION_TOKEN_INVALID' } })
      expect(submitJob).not.toHaveBeenCalled()

      // 网页自带的去重键优先于提交令牌；同一令牌的重复提交共享首次结果。
      const first = send('first', 'jobs.submit', {
        request: { ...request, idempotencyKey: 'order-1' },
        token,
      })
      const repeated = send('repeated', 'jobs.submit', {
        request: { ...request, idempotencyKey: 'order-1', input: { order: 2 } },
        token,
      })
      await vi.waitFor(() => expect(submitJob).toHaveBeenCalledTimes(1))
      complete?.(job)
      await expect(first).resolves.toMatchObject({ ok: true, result: job })
      await expect(repeated).resolves.toMatchObject({ ok: true, result: job })
      expect(submitJob.mock.calls[0][1]).toMatchObject({
        idempotencyKey: 'order-1',
      })

      now += 120_000
      await expect(
        send('expired', 'jobs.submit', { request, token }),
      ).resolves.toMatchObject({ error: { code: 'SUBMISSION_TOKEN_INVALID' } })
      const fresh = await send('fresh', 'jobs.reserve')
      if (!fresh.ok) {
        throw new Error('Could not reserve a new submission')
      }
      const freshToken = (fresh.result as { token: string }).token
      expect(freshToken).not.toBe(token)

      service.close()
      service = makeService({ submitJob, trust }).service
      const [restoredBrowser, restoredDesktop] = memoryTransport()
      service.accept(origin, restoredDesktop)
      const restored = createRawClient(restoredBrowser)
      await restored('hello', 'hello', { protocol: PROTOCOL_VERSION })
      await restored('auth', 'authenticate', { token: 'auth-1' })
      await expect(
        restored('old-token', 'jobs.submit', { request, token: freshToken }),
      ).resolves.toMatchObject({ error: { code: 'SUBMISSION_TOKEN_INVALID' } })
      restoredBrowser.close()
      expect(submitJob).toHaveBeenCalledTimes(1)
    } finally {
      complete?.(job)
      browser.close()
      otherBrowser.close()
      service.close()
      clock.mockRestore()
    }
  })

  it.each(['disconnect', 'timeout', 'restart'])(
    'retries a submission after %s with the same idempotency key',
    async (failure) => {
      const job = {
        createdAt: 1,
        id: 'job-1',
        printerName: 'office',
        sequence: 1,
        source: 'web',
        status: 'queued' as const,
        updatedAt: 1,
        warnings: [],
      }
      const accepted = new Set<string>()
      const processJob = vi.fn()
      const submitJob = vi.fn((trustId: string, request: PrintRequest) => {
        const key = `${trustId}/${request.idempotencyKey}`
        if (!accepted.has(key)) {
          accepted.add(key)
          processJob()
        }
        return job
      })
      const trust: TrustRecord = {
        account: '',
        createdAt: 1,
        id: 'trust-1',
        origin,
      }
      const host = {
        submitJob,
        trust: {
          add: () => ({ record: trust, token: 'token' }),
          authenticate: (webOrigin: string, token: string) =>
            webOrigin === origin && token === 'token' ? trust : undefined,
          list: () => [trust],
          remove() {},
        },
      }
      let { service } = makeService(host)
      const submittedTokens: string[] = []
      const submittedKeys: string[] = []
      let dropped = false
      const openTransport = vi.fn(async () => {
        const [browser, desktop] = memoryTransport()
        service.accept(origin, {
          ...desktop,
          send(text) {
            const response = JSON.parse(text) as {
              ok: boolean
              result?: { id?: string }
            }
            if (!dropped && response.ok && response.result?.id === job.id) {
              dropped = true
              if (failure === 'disconnect') {
                desktop.close()
              }
              if (failure === 'restart') {
                const stopped = service
                service = makeService(host).service
                stopped.close()
              }
              return
            }
            desktop.send(text)
          },
        })
        return {
          ...browser,
          send(text: string) {
            const message = JSON.parse(text) as {
              method: string
              params: { request?: PrintRequest; token?: string }
            }
            if (
              message.method === 'jobs.submit' &&
              message.params.token &&
              message.params.request
            ) {
              submittedTokens.push(message.params.token)
              submittedKeys.push(message.params.request.idempotencyKey)
            }
            browser.send(text)
          },
        }
      })
      const client = createDesktopSession({
        openTransport,
        timing: { requestTimeoutMs: 100 },
        url: 'memory',
      })
      try {
        await client.connect()
        await client.pair(service.createPairing().code)
        await expect(
          client.submit({ input: {}, template: { pages: [{}] } }),
        ).resolves.toMatchObject(job)
        expect(processJob).toHaveBeenCalledTimes(1)
        expect(submitJob).toHaveBeenCalledTimes(failure === 'restart' ? 2 : 1)
        expect(submittedTokens).toHaveLength(failure === 'restart' ? 3 : 2)
        expect(submittedTokens[1]).toBe(submittedTokens[0])
        if (failure === 'restart') {
          expect(submittedTokens[2]).not.toBe(submittedTokens[0])
        }
        expect(new Set(submittedKeys).size).toBe(1)
        expect(openTransport).toHaveBeenCalledTimes(
          failure === 'timeout' ? 1 : 2,
        )
      } finally {
        client.dispose()
        service.close()
      }
    },
  )

  it('recovers an unconfirmed submission across browser client instances without storing document data', async () => {
    const { service } = makeService({
      submitJob: (_trustId, request) => ({
        createdAt: 1,
        id: request.idempotencyKey,
        printerName: request.printerName,
        sequence: 1,
        source: 'web',
        status: 'queued',
        updatedAt: 1,
        warnings: [],
      }),
    })
    let credential: string | undefined
    const credentials = {
      clear() {
        credential = undefined
      },
      read: () => credential,
      write(token: string) {
        credential = token
      },
    }
    const items = new Map<string, string>()
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      key: (index: number) => [...items.keys()][index] ?? null,
      get length() {
        return items.size
      },
      removeItem: (key: string) => {
        items.delete(key)
      },
      setItem: (key: string, value: string) => {
        items.set(key, value)
      },
    }
    function openClient(dropResponse: boolean) {
      return createDesktopSession({
        autoReconnect: false,
        credentials,
        openTransport() {
          const [browser, desktop] = memoryTransport()
          service.accept(origin, {
            ...desktop,
            send(text) {
              const value = JSON.parse(text) as {
                result?: { printerName?: string }
              }
              if (dropResponse && value.result?.printerName) {
                desktop.close()
              } else {
                desktop.send(text)
              }
            },
          })
          return Promise.resolve(browser)
        },
        pendingSubmissions: createBrowserPendingSubmissions('memory', storage),
        url: 'memory',
      })
    }
    const first = openClient(true)
    const second = openClient(false)
    const offlineTransport = vi.fn(() => Promise.reject(new Error('Offline')))
    const offline = createDesktopSession({
      openTransport: offlineTransport,
      pendingSubmissions: createBrowserPendingSubmissions('memory', storage),
      url: 'memory',
    })
    const content = { data: 'PGgxPk9yZGVyIDE8L2gxPg==', type: 'html' } as const
    try {
      await first.connect()
      const { trustId } = await first.pair(service.createPairing().code)
      await expect(first.submit({ content })).rejects.toThrow()
      expect([...items.values()].join('')).not.toContain(content.data)
      first.dispose()

      const pending = await offline.listPendingSubmissions(trustId)
      await expect(
        offline.listPendingSubmissions('other-trust'),
      ).resolves.toEqual([])
      await offline.forgetPendingSubmission(
        pending[0].idempotencyKey,
        'other-trust',
      )
      expect(offlineTransport).not.toHaveBeenCalled()
      await expect(second.listPendingSubmissions()).resolves.toEqual(pending)
      expect(pending).toEqual([
        {
          createdAt: expect.any(Number),
          idempotencyKey: expect.stringMatching(/^[a-f0-9-]{36}$/u),
          printerName: 'office',
        },
      ])
      const printers = await second.listPrinters()
      const printer = printers.default()
      const { idempotencyKey } = pending[0]
      await expect(
        printer?.submit({ content, idempotencyKey }),
      ).resolves.toMatchObject({ id: idempotencyKey })
      expect(await second.listPendingSubmissions()).toEqual([])
      expect(items.size).toBe(0)
      const store = createBrowserPendingSubmissions('memory', storage)
      store?.write(trustId, pending[0])
      await offline.forgetPendingSubmission(pending[0].idempotencyKey, trustId)
      expect(items.size).toBe(0)
      expect(offlineTransport).not.toHaveBeenCalled()
    } finally {
      offline.dispose()
      first.dispose()
      second.dispose()
      service.close()
    }
  })

  it('finds printers and submits to the selected or system default printer', async () => {
    const submitJob = vi.fn((_trustId: string, request: PrintRequest) => {
      return {
        createdAt: 1,
        id: 'job-1',
        printerName: request.printerName,
        sequence: 1,
        source: 'web',
        status: 'queued' as const,
        updatedAt: 1,
        warnings: [],
      }
    })
    const { openTransport, service } = makeService({
      listPrinters: () => [
        {
          description: '',
          displayName: 'Office',
          isDefault: true,
          name: 'office',
        },
        {
          description: '',
          displayName: 'Microsoft Print to PDF',
          isDefault: false,
          name: 'pdf',
        },
      ],
      submitJob,
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)
      const printers = await client.listPrinters()
      expect(printers.default()).toBe(printers[0])
      expect(printers.at(1)).toBe(printers.find(/microsoft.*pdf/gi))
      expect(printers.index(1)).toBe(printers[1])
      expect(printers.index(-1)).toBe(printers[1])
      expect(printers.index(2)).toBeUndefined()
      expect(printers.find(/microsoft.*pdf/gi)).toBe(printers[1])
      expect(printers.find(/pdf/gy)).toBe(printers[1])
      expect(printers.find(/print/y)).toBeUndefined()
      expect(printers.find((printer) => printer.name === 'pdf')).toBe(
        printers[1],
      )
      expect(printers.find(/missing/)).toBeUndefined()
      const options = { input: { order: 1 }, template: { pages: [{}] } }
      await printers[1].submit(options)
      const settings: NonNullable<PrintRequest['options']> = {
        duplex: 'long-edge',
        grayscale: true,
        mode: 'silent',
        orientation: 'landscape',
        pageParity: 'odd',
        pageRanges: [{ from: 1, to: 1 }],
        paperName: 'A4',
        scaling: { mode: 'custom' as const, percent: 150 },
      }
      await client.submit({ ...options, copies: 2, options: settings })
      expect(submitJob).toHaveBeenNthCalledWith(1, 'trust-1', {
        copies: 1,
        document: options.template,
        idempotencyKey: expect.any(String),
        input: options.input,
        printerName: 'pdf',
      })
      expect(submitJob).toHaveBeenNthCalledWith(2, 'trust-1', {
        copies: 2,
        document: options.template,
        idempotencyKey: expect.any(String),
        input: options.input,
        options: settings,
        printerName: 'office',
      })
      expect(submitJob.mock.calls[0][1].idempotencyKey).not.toBe(
        submitJob.mock.calls[1][1].idempotencyKey,
      )
      const content = { data: 'PGgxPm9rPC9oMT4=', type: 'html' } as const
      await client.submit({ content })
      expect(submitJob).toHaveBeenNthCalledWith(3, 'trust-1', {
        content,
        copies: 1,
        idempotencyKey: expect.any(String),
        input: {},
        printerName: 'office',
      })
      await expect(
        client.submit({ content: { ...content, data: '!invalid' } }),
      ).rejects.toThrow('Invalid request parameters')
      expect(submitJob).toHaveBeenCalledTimes(3)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('waits for desktop selection and reports cancellation without submitting', async () => {
    const printer = {
      description: '',
      displayName: 'Office',
      isDefault: false,
      name: 'office',
    }
    let choose: ((selected: null | typeof printer) => void) | undefined
    const selectPrinter = vi.fn((_trust: TrustRecord, _signal: AbortSignal) => {
      return new Promise<null | typeof printer>((resolve) => {
        choose = resolve
      })
    })
    const submitJob = vi.fn((_trustId: string, request: PrintRequest) => {
      return {
        createdAt: 1,
        id: 'job-1',
        printerName: request.printerName,
        sequence: 1,
        source: 'web',
        status: 'queued' as const,
        updatedAt: 1,
        warnings: [],
      }
    })
    const { openTransport, service } = makeService({
      listPrinters: () => [printer],
      selectPrinter,
      submitJob,
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    const options = { input: {}, template: { pages: [{}] } }
    try {
      await client.connect()
      await client.pair(service.createPairing().code, 'Alice')
      expect((await client.listPrinters()).default()).toBeUndefined()
      const selected = client.submit(options)
      await vi.waitFor(() => expect(selectPrinter).toHaveBeenCalledTimes(1))
      expect(selectPrinter.mock.calls[0][0]).toMatchObject({
        account: 'Alice',
        origin,
      })
      expect(submitJob).not.toHaveBeenCalled()
      choose?.(printer)
      await expect(selected).resolves.toMatchObject({ printerName: 'office' })
      const cancelled = client.submit(options)
      await vi.waitFor(() => expect(selectPrinter).toHaveBeenCalledTimes(2))
      choose?.(null)
      await expect(cancelled).rejects.toMatchObject({
        code: 'PRINTER_SELECTION_CANCELLED',
      })
      expect(submitJob).toHaveBeenCalledTimes(1)
    } finally {
      choose?.(null)
      client.dispose()
      service.close()
    }
  })

  it('aborts a pending printer selection when the connection closes', async () => {
    let signal: AbortSignal | undefined
    const selectPrinter = vi.fn(
      (_trust: TrustRecord, currentSignal: AbortSignal) => {
        signal = currentSignal
        return new Promise<null>(() => {})
      },
    )
    const submitJob = vi.fn(() => {
      throw new Error('Unexpected job')
    })
    const { openTransport, service } = makeService({
      listPrinters: () => [],
      selectPrinter,
      submitJob,
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)
      const submission = client.submit({ input: {}, template: { pages: [{}] } })
      const rejected = expect(submission).rejects.toThrow(
        'Connection was disposed',
      )
      await vi.waitFor(() => expect(selectPrinter).toHaveBeenCalled())
      client.dispose()
      await rejected
      expect(signal?.aborted).toBe(true)
      expect(submitJob).not.toHaveBeenCalled()
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('expires a desktop selection without submitting the job', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const selectPrinter = vi.fn(
      (_trust: TrustRecord, currentSignal: AbortSignal) => {
        signal = currentSignal
        return new Promise<null>(() => {})
      },
    )
    const submitJob = vi.fn(() => {
      throw new Error('Unexpected job')
    })
    const { openTransport, service } = makeService({
      listPrinters: () => [],
      selectPrinter,
      submitJob,
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      timing: { heartbeatIntervalMs: 200_000 },
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)
      const submission = client.submit({ input: {}, template: { pages: [{}] } })
      const rejected = expect(submission).rejects.toMatchObject({
        code: 'PRINTER_SELECTION_EXPIRED',
      })
      await vi.advanceTimersByTimeAsync(0)
      expect(selectPrinter).toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(120_000)
      await rejected
      expect(signal?.aborted).toBe(true)
      expect(submitJob).not.toHaveBeenCalled()
    } finally {
      client.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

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
    let approveSignal: AbortSignal | undefined
    const approve = vi.fn(
      (_request: { account: string; origin: string }, signal: AbortSignal) => {
        approveSignal = signal
        return new Promise<boolean>((resolve) => {
          approvePairing = resolve
        })
      },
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
      expect(approveSignal?.aborted).toBe(true)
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

  it('aborts an approval when its pairing code expires', async () => {
    vi.useFakeTimers()
    let approveSignal: AbortSignal | undefined
    const { openTransport, service } = makeService({
      approve: (
        _request: { account: string; origin: string },
        signal: AbortSignal,
      ) => {
        approveSignal = signal
        return new Promise<boolean>(() => {})
      },
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const pairing = client.pair(service.createPairing().code)
      const rejected = expect(pairing).rejects.toMatchObject({
        code: 'PAIRING_EXPIRED',
      })
      await vi.advanceTimersByTimeAsync(120_000)
      await rejected
      expect(approveSignal?.aborted).toBe(true)
      expect(service.info().trusts).toEqual([])
    } finally {
      client.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

  it('aborts an approval when a new pairing code replaces it', async () => {
    let approveSignal: AbortSignal | undefined
    const { openTransport, service } = makeService({
      approve: (
        _request: { account: string; origin: string },
        signal: AbortSignal,
      ) => {
        approveSignal = signal
        return new Promise<boolean>(() => {})
      },
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const first = client.pair(service.createPairing().code)
      const rejected = expect(first).rejects.toMatchObject({
        code: 'PAIRING_EXPIRED',
      })
      await vi.waitFor(() => expect(approveSignal).toBeDefined())
      const secondCode = service.createPairing().code
      await rejected
      expect(approveSignal?.aborted).toBe(true)
      expect(service.info().pairing?.code).toBe(secondCode)
    } finally {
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

  it('answers requests beyond a connection limit with SERVER_BUSY and leaves other connections alone', async () => {
    let release: (() => void) | undefined
    const { openTransport, service } = makeService({
      limits: { maxInFlightRequests: 1 },
      listPrinters: () =>
        new Promise<[]>((resolve) => {
          release = () => resolve([])
        }),
    })
    const [browser, desktop] = memoryTransport()
    service.accept(origin, desktop)
    const send = createRawClient(browser)
    const other = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await expect(
        send('hello', 'hello', { protocol: PROTOCOL_VERSION }),
      ).resolves.toMatchObject({
        ok: true,
      })
      await expect(
        send('pair', 'pair', {
          account: '',
          code: service.createPairing().code,
        }),
      ).resolves.toMatchObject({ ok: true })

      const slow = send('slow', 'printers.list')
      await expect(send('busy', 'ping')).resolves.toEqual({
        error: { code: 'SERVER_BUSY', message: 'Too many concurrent requests' },
        id: 'busy',
        ok: false,
      })

      // 另一条连接不受影响，超额的连接在请求完成后恢复可用。
      await other.connect()
      await other.pair(service.createPairing().code)
      await expect(other.ping()).resolves.toBeGreaterThan(0)
      release?.()
      await expect(slow).resolves.toEqual({ id: 'slow', ok: true, result: [] })
      await expect(send('again', 'ping')).resolves.toMatchObject({ ok: true })
      expect(service.info().connections).toBe(2)
    } finally {
      release?.()
      browser.close()
      other.dispose()
      service.close()
    }
  })

  it('rejects a request beyond the negotiated message size without closing the connection', async () => {
    const submitJob = vi.fn(() => {
      throw new Error('Unexpected job')
    })
    const { openTransport, service } = makeService({
      limits: { maxMessageBytes: 512 },
      submitJob,
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)

      const oversized = await client
        .submit({
          copies: 1,
          input: {},
          template: { pages: [{ pad: '界'.repeat(512) }] },
        })
        .catch((error: unknown) => error)
      expect(oversized).toBeInstanceOf(DesktopClientError)
      expect(oversized).toMatchObject({
        message: 'Request exceeds the message size limit',
      })
      expect(submitJob).not.toHaveBeenCalled()
      expect(client.getStatus()).toMatchObject({
        lastError: null,
        state: 'connected',
      })
      await expect(client.ping()).resolves.toBeGreaterThan(0)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('reports local validation failures as SDK errors without sending them', async () => {
    const submitJob = vi.fn(() => {
      throw new Error('Unexpected job')
    })
    const { openTransport, service } = makeService({ submitJob })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)

      const missing = await client.getJob('').catch((error: unknown) => error)
      const empty = await client
        .submit({
          copies: 1,
          input: {},
          template: { pages: [] },
        })
        .catch((error: unknown) => error)
      for (const error of [missing, empty]) {
        expect(error).toBeInstanceOf(DesktopClientError)
        expect(error).toMatchObject({ message: 'Invalid request parameters' })
      }
      expect(submitJob).not.toHaveBeenCalled()
      expect(client.getStatus().state).toBe('connected')
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('queues requests beyond the negotiated in-flight limit instead of losing the connection', async () => {
    let release: (() => void) | undefined
    const { openTransport, service } = makeService({
      limits: { maxInFlightRequests: 1 },
      listPrinters: () =>
        new Promise<[]>((resolve) => {
          release = () => resolve([])
        }),
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)

      const printers = client.listPrinters()
      const job = client.getJob('missing')
      await vi.waitFor(() => expect(release).toBeDefined())
      release?.()
      await expect(printers).resolves.toEqual([])
      await expect(job).rejects.toMatchObject({ code: 'JOB_NOT_FOUND' })
      expect(client.getStatus()).toMatchObject({
        lastError: null,
        state: 'connected',
      })
    } finally {
      release?.()
      client.dispose()
      service.close()
    }
  })

  it('completes a burst larger than the in-flight limit', async () => {
    const { openTransport, service } = makeService()
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)

      const results = await Promise.allSettled(
        Array.from({ length: 40 }, () => client.getJob('missing')),
      )
      for (const result of results) {
        expect(result).toMatchObject({
          reason: { code: 'JOB_NOT_FOUND' },
          status: 'rejected',
        })
      }
      expect(client.getStatus().state).toBe('connected')
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('keeps a pairing code for other origins after one origin uses up its attempts', async () => {
    const { openTransport, service } = makeService({
      limits: { maxPairingAttempts: 2 },
    })
    const [attacker, desktop] = memoryTransport()
    service.accept('https://attacker.example', desktop)
    const send = createRawClient(attacker)
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await expect(
        send('hello', 'hello', { protocol: PROTOCOL_VERSION }),
      ).resolves.toMatchObject({ ok: true })
      const { code } = service.createPairing()
      for (const id of ['wrong-1', 'wrong-2']) {
        await expect(
          send(id, 'pair', { account: '', code: '000000' }),
        ).resolves.toMatchObject({
          error: { code: 'PAIRING_INVALID' },
          ok: false,
        })
      }

      // 用完次数的来源即使拿到正确的码也不能配对，配对码本身仍然有效。
      await expect(
        send('correct', 'pair', { account: '', code }),
      ).resolves.toMatchObject({
        error: { code: 'PAIRING_INVALID' },
        ok: false,
      })
      expect(service.info().pairing).not.toBeNull()

      await client.connect()
      await expect(client.pair(code)).resolves.toMatchObject({
        trustId: 'trust-1',
      })
      expect(service.info().trusts).toMatchObject([{ origin }])
    } finally {
      attacker.close()
      client.dispose()
      service.close()
    }
  })

  it('rejects pairing labels with control characters before sending them', async () => {
    const approve = vi.fn(async () => true)
    const { openTransport, service } = makeService({ approve })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const { code } = service.createPairing()
      const forged = `alice\n\n${'系'.repeat(100)}\u202E`

      await expect(client.pair(code, forged)).rejects.toMatchObject({
        message: 'Invalid request parameters',
      })
      expect(approve).not.toHaveBeenCalled()
      expect(service.info().pairing).not.toBeNull()

      await expect(client.pair(code, 'alice')).resolves.toMatchObject({
        trustId: 'trust-1',
      })
      expect(approve).toHaveBeenCalledWith(
        { account: 'alice', origin },
        expect.any(AbortSignal),
      )
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('records the reason when the service closes the connection', async () => {
    const { openTransport, service } = makeService()
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      const { trustId } = await client.pair(service.createPairing().code)

      service.revoke(trustId)
      await vi.waitFor(() =>
        expect(client.getStatus()).toMatchObject({
          lastClose: { kind: 'policy', message: 'Trust revoked' },
          lastError: 'Desktop client disconnected',
          state: 'disconnected',
        }),
      )

      // 快照之间相互隔离，监听器修改关闭原因不影响其他调用方。
      const close = client.getStatus().lastClose
      if (close) {
        close.message = 'changed'
      }
      expect(client.getStatus().lastClose?.message).toBe('Trust revoked')
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('backs off automatic reconnects while the service is unreachable', async () => {
    vi.useFakeTimers()
    let attempts = 0
    const client = createDesktopSession({
      openTransport: () => {
        attempts += 1
        return Promise.reject(new TransportUnavailable())
      },
      url: 'memory',
    })
    try {
      await client.connect().catch(() => undefined)
      const delays = [3000, 6000, 12_000, 24_000, 30_000, 30_000]
      for (const [index, delay] of delays.entries()) {
        expect(attempts).toBe(index + 1)
        await vi.advanceTimersByTimeAsync(delay - 1)
        expect(attempts).toBe(index + 1)
        await vi.advanceTimersByTimeAsync(1)
      }

      expect(attempts).toBe(delays.length + 1)
      expect(client.getStatus().lastError).toBe('Desktop client is unavailable')
      client.dispose()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      client.dispose()
      vi.useRealTimers()
    }
  })

  it('restarts from the initial delay after a successful connection', async () => {
    vi.useFakeTimers()
    const { openTransport } = makeService()
    let attempts = 0
    let transport: TextTransport | undefined
    const client = createDesktopSession({
      openTransport: async () => {
        attempts += 1
        if (attempts < 3) {
          throw new TransportUnavailable()
        }

        transport = await openTransport()
        return transport
      },
      url: 'memory',
    })
    try {
      await client.connect().catch(() => undefined)
      await vi.advanceTimersByTimeAsync(3000)
      expect(attempts).toBe(2)
      await vi.advanceTimersByTimeAsync(6000)
      expect(attempts).toBe(3)
      expect(client.getStatus().state).toBe('pairing-required')

      // 握手成功后退避归零，之后的断线仍从初始间隔重连。
      transport?.close()
      await vi.advanceTimersByTimeAsync(2999)
      expect(attempts).toBe(3)
      await vi.advanceTimersByTimeAsync(1)
      expect(attempts).toBe(4)
    } finally {
      client.dispose()
      vi.useRealTimers()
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
      expect(() =>
        createDesktopSession({
          openTransport: () => new Promise(() => {}),
          timing: { maxReconnectDelayMs: 1000 },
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

  it('cancels and lists jobs with per-trust isolation', async () => {
    const canceled: PrintJob = {
      createdAt: 1,
      id: 'job-1',
      printerName: 'office',
      sequence: 2,
      source: 'web',
      status: 'canceled',
      updatedAt: 2,
      warnings: [],
    }
    const submitting: PrintJob = {
      createdAt: 3,
      id: 'job-2',
      printerName: 'office',
      sequence: 3,
      source: 'web',
      status: 'submitting',
      updatedAt: 3,
      warnings: [],
    }
    const previewing: PrintJob = {
      ...submitting,
      id: 'job-3',
      sequence: 4,
      status: 'previewing',
    }
    const jobs = [canceled, submitting, previewing]
    let { openTransport, service } = makeService({
      cancelJob: (trustId, id) => {
        if (trustId !== 'trust-1') {
          return null
        }
        if (id === submitting.id) {
          throw new ProtocolError('JOB_NOT_CANCELLABLE')
        }
        return id === canceled.id ? canceled : null
      },
      getJob: (trustId, id) => {
        return trustId === 'trust-1'
          ? (jobs.find((entry) => entry.id === id) ?? null)
          : null
      },
      listJobs: (trustId, params) => {
        if (trustId !== 'trust-1') {
          return []
        }
        return params.status
          ? jobs.filter((entry) => entry.status === params.status)
          : jobs
      },
    })
    const client = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await client.connect()
      await client.pair(service.createPairing().code)
      await expect(client.listJobs()).resolves.toEqual(jobs)
      await expect(client.getJob(previewing.id)).resolves.toEqual(previewing)
      await expect(client.listJobs({ status: 'previewing' })).resolves.toEqual([
        previewing,
      ])
      await expect(
        client.listJobs({ limit: 1, status: 'submitting' }),
      ).resolves.toEqual([submitting])
      await expect(client.cancelJob(canceled.id)).resolves.toMatchObject(
        canceled,
      )
      await expect(client.cancelJob(submitting.id)).rejects.toMatchObject({
        code: 'JOB_NOT_CANCELLABLE',
      })
      await expect(client.cancelJob('missing')).rejects.toMatchObject({
        code: 'JOB_NOT_FOUND',
      })
    } finally {
      client.dispose()
      service.close()
    }

    // 宿主未提供可选操作时返回 METHOD_NOT_FOUND。
    ;({ openTransport, service } = makeService())
    const bare = createDesktopSession({
      autoReconnect: false,
      openTransport,
      url: 'memory',
    })
    try {
      await bare.connect()
      await bare.pair(service.createPairing().code)
      await expect(bare.cancelJob(canceled.id)).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      await expect(bare.listJobs()).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
    } finally {
      bare.dispose()
      service.close()
    }
  })

  it('does not restore a failed watch but restores a later successful one', async () => {
    const { add, service } = makeService()
    const { record, token } = add(origin, '')
    const onJobChanged = vi.fn()
    const watch = vi.fn()
    let rejectWatch = true
    const client = createDesktopSession({
      credentials: { clear() {}, read: () => token, write() {} },
      onJobChanged,
      openTransport: async () => {
        const [browser, desktop] = memoryTransport()
        service.accept(origin, desktop)
        return {
          ...browser,
          send(text) {
            const request = parseRequest(JSON.parse(text))
            if (request.method === 'jobs.watch') {
              watch()
              if (rejectWatch) {
                desktop.send(
                  JSON.stringify({
                    error: { code: 'SERVER_BUSY', message: 'Busy' },
                    id: request.id,
                    ok: false,
                  }),
                )
                return
              }
            }
            browser.send(text)
          },
        }
      },
      url: 'memory',
    })
    try {
      await expect(client.watchJobs()).rejects.toMatchObject({
        code: 'SERVER_BUSY',
      })
      await client.reconnect()
      expect(watch).toHaveBeenCalledTimes(1)
      expect(onJobChanged).not.toHaveBeenCalled()
      rejectWatch = false
      await client.watchJobs()
      await client.reconnect()
      await vi.waitFor(() => expect(onJobChanged).toHaveBeenCalledTimes(1))
      expect(watch).toHaveBeenCalledTimes(3)
      await client.unwatchJobs()
      service.publishJobsChanged(record.id)
      await client.reconnect()
      expect(watch).toHaveBeenCalledTimes(3)
    } finally {
      client.dispose()
      service.close()
    }
  })

  it('restores watch polling for an unsupported method and stops it on unwatch', async () => {
    vi.useFakeTimers()
    const { add, service } = makeService()
    const { token } = add(origin, '')
    const onJobChanged = vi.fn()
    const client = createDesktopSession({
      credentials: { clear() {}, read: () => token, write() {} },
      onJobChanged,
      openTransport: async () => {
        const [browser, desktop] = memoryTransport()
        service.accept(origin, desktop)
        return {
          ...browser,
          send(text) {
            const request = parseRequest(JSON.parse(text))
            if (request.method !== 'jobs.watch') {
              browser.send(text)
              return
            }
            desktop.send(
              JSON.stringify({
                error: { code: 'METHOD_NOT_FOUND', message: 'Unknown method' },
                id: request.id,
                ok: false,
              }),
            )
          },
        }
      },
      url: 'memory',
    })
    try {
      await client.watchJobs()
      await vi.advanceTimersByTimeAsync(2000)
      expect(onJobChanged).toHaveBeenCalledTimes(1)
      await client.reconnect()
      await vi.advanceTimersByTimeAsync(0)
      expect(onJobChanged).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(2000)
      expect(onJobChanged).toHaveBeenCalledTimes(3)
      await client.unwatchJobs()
      await vi.advanceTimersByTimeAsync(2000)
      expect(onJobChanged).toHaveBeenCalledTimes(3)
    } finally {
      client.dispose()
      service.close()
      vi.useRealTimers()
    }
  })

  it.each(['error response', 'different version', 'error response then close'])(
    'does not auto-reconnect after a protocol mismatch: %s',
    async (mode) => {
      vi.useFakeTimers()
      const { openTransport: compatible, service } = makeService()
      let upgraded = false
      const openTransport = vi.fn(async () => {
        if (upgraded) {
          return compatible()
        }
        const [browser, desktop] = memoryTransport()
        desktop.subscribe({
          close() {},
          message(text) {
            const { id } = parseRequest(JSON.parse(text))
            desktop.send(
              JSON.stringify(
                mode !== 'different version'
                  ? {
                      error: {
                        code: 'PROTOCOL_MISMATCH',
                        message: 'Unsupported protocol version',
                      },
                      id,
                      ok: false,
                    }
                  : {
                      id,
                      ok: true,
                      result: {
                        limits: resolveServiceLimits(),
                        name: 'Test',
                        protocol: PROTOCOL_VERSION + 1,
                        version: '1.0.0',
                      },
                    },
              ),
            )
            if (mode === 'error response then close') {
              desktop.close()
            }
          },
        })
        return browser
      })
      const client = createDesktopSession({ openTransport, url: 'memory' })
      try {
        await expect(client.connect()).rejects.toThrow(
          'Unsupported protocol version',
        )
        expect(client.getStatus()).toMatchObject({
          lastError: 'Unsupported protocol version',
          state: 'disconnected',
        })
        await vi.advanceTimersByTimeAsync(60_000)
        expect(openTransport).toHaveBeenCalledTimes(1)
        expect(vi.getTimerCount()).toBe(0)
        upgraded = true
        await client.reconnect()
        expect(client.getStatus()).toMatchObject({
          lastError: null,
          state: 'pairing-required',
        })
      } finally {
        client.dispose()
        service.close()
        vi.useRealTimers()
      }
    },
  )

  it('distinguishes a pending pairing approval from completed authentication', async () => {
    const approval = Promise.withResolvers<boolean>()
    const approve = vi.fn(() => approval.promise)
    const { openTransport, service } = makeService({ approve })
    const peer = await openTransport()
    const request = createRawClient(peer)
    const params = { account: '', code: service.createPairing().code }
    try {
      await request('hello', 'hello', { protocol: PROTOCOL_VERSION })
      const pairing = request('pair', 'pair', params)
      await vi.waitFor(() => expect(approve).toHaveBeenCalled())
      await expect(
        request('authenticate', 'authenticate', { token: 'token' }),
      ).resolves.toMatchObject({
        error: {
          code: 'ALREADY_AUTHENTICATED',
          message: 'Pairing approval in progress',
        },
      })
      approval.resolve(true)
      await expect(pairing).resolves.toMatchObject({ ok: true })
      await expect(request('again', 'pair', params)).resolves.toMatchObject({
        error: {
          code: 'ALREADY_AUTHENTICATED',
          message: 'Already authenticated',
        },
      })
    } finally {
      approval.resolve(false)
      service.close()
    }
  })

  it.each([512, 513])(
    'enforces the printer queue name bound in list and selection results: %s',
    async (length) => {
      const printer = {
        description: '',
        displayName: 'Office',
        isDefault: true,
        name: 'x'.repeat(length),
      }
      const onError = vi.fn()
      const { openTransport, service } = makeService({
        listPrinters: () => [printer],
        onError,
        selectPrinter: async () => printer,
      })
      const request = createRawClient(await openTransport())
      try {
        await request('hello', 'hello', { protocol: PROTOCOL_VERSION })
        await request('pair', 'pair', {
          account: '',
          code: service.createPairing().code,
        })
        const list = await request('list', 'printers.list')
        const select = await request('select', 'printers.select')
        if (length === 512) {
          expect(list).toMatchObject({ ok: true, result: [printer] })
          expect(select).toMatchObject({ ok: true, result: printer })
          expect(onError).not.toHaveBeenCalled()
        } else {
          expect(list).toMatchObject({ error: { code: 'INTERNAL_ERROR' } })
          expect(select).toMatchObject({ error: { code: 'INTERNAL_ERROR' } })
          expect(onError).toHaveBeenCalledTimes(2)
        }
      } finally {
        service.close()
      }
    },
  )

  it('pushes throttled job events only to watchers of the affected trust', async () => {
    const { openTransport, service } = makeService()
    const events: number[] = []
    const watcher = createDesktopSession({
      autoReconnect: false,
      onJobChanged() {
        events.push(Date.now())
      },
      openTransport,
      url: 'memory',
    })
    const otherEvents = vi.fn()
    const otherWatcher = createDesktopSession({
      autoReconnect: false,
      onJobChanged: otherEvents,
      openTransport,
      url: 'memory',
    })
    try {
      await watcher.connect()
      const { trustId } = await watcher.pair(service.createPairing().code)
      const other = await otherWatcher.pair(service.createPairing().code)
      expect(other.trustId).not.toBe(trustId)
      await otherWatcher.watchJobs()
      await expect(watcher.watchJobs()).resolves.toEqual({})
      await watcher.unwatchJobs()
      service.publishJobsChanged(trustId)
      await new Promise((resolve) => setTimeout(resolve, 260))
      expect(events).toHaveLength(0)

      await watcher.watchJobs()
      service.publishJobsChanged(trustId)
      service.publishJobsChanged(trustId)
      service.publishJobsChanged(trustId)
      await vi.waitFor(() => expect(events).toHaveLength(1))
      await new Promise((resolve) => setTimeout(resolve, 260))
      // 同一连接的多次通知按节流合并为一条事件，退订后不再推送。
      expect(events).toHaveLength(1)
      expect(otherEvents).not.toHaveBeenCalled()
    } finally {
      watcher.dispose()
      otherWatcher.dispose()
      service.close()
    }
  })

  it('isolates both synchronous and asynchronous job notification failures', async () => {
    const { openTransport, service } = makeService()
    const onError = vi.fn()
    const syncError = new Error('sync callback failure')
    const asyncError = new Error('async callback failure')
    const onJobChanged = vi
      .fn<() => Promise<void> | void>()
      .mockImplementationOnce(() => {
        throw syncError
      })
      .mockRejectedValueOnce(asyncError)
    const client = createDesktopSession({
      onError,
      onJobChanged,
      openTransport,
      url: 'memory',
    })
    try {
      const { trustId } = await client.pair(service.createPairing().code)
      await client.watchJobs()
      service.publishJobsChanged(trustId)
      await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(syncError))
      service.publishJobsChanged(trustId)
      await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(asyncError))
      expect(client.getStatus().state).toBe('connected')
      await expect(client.ping()).resolves.toEqual(expect.any(Number))
    } finally {
      client.dispose()
      service.close()
    }
  })
})
