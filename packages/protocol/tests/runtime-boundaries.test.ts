import { afterEach, describe, expect, it, vi } from 'vitest'

import { Client } from '../src/client/client'
import { SendWindow } from '../src/client/send-window'
import { classifyFrame } from '../src/protocol/envelope'
import { defaultTimers } from '../src/runtime/timers'
import { Server } from '../src/server/server'
import { createLoopbackPair } from '../src/transport/loopback'
import { exceedsByteLimit } from '../src/transport/utf8'

afterEach(() => {
  vi.useRealTimers()
})

describe('runtime boundaries', () => {
  it('closes a silent peer after its heartbeat probe expires', async () => {
    vi.useFakeTimers()
    const server = new Server({
      allowUnauthenticated: true,
      heartbeat: { intervalMs: 20, timeoutMs: 30 },
    })
    const pair = createLoopbackPair()
    const close = vi.fn()
    const message = vi.fn()
    pair.client.subscribe({ close, message })
    server.acceptConnection(pair.server)
    await vi.advanceTimersToNextTimerAsync()
    expect(message).toHaveBeenCalledWith(JSON.stringify({ ctl: 'ping' }))
    await vi.advanceTimersByTimeAsync(29)
    expect(close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(close).toHaveBeenCalledWith({
      kind: 'policy',
      message: 'heartbeat timeout',
    })
    expect(server.connectionCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('notifies the host after closing a session and isolates observer errors', async () => {
    const notificationError = new Error('observer failed')
    const diagnostics = vi.fn()
    const onConnectionClosed = vi.fn(() => {
      expect(server.connectionCount).toBe(0)
      expect(server.authenticatedConnectionCount).toBe(0)
      throw notificationError
    })
    const server = new Server({
      authenticate: () => ({ id: 'owner' }),
      diagnostics,
      onConnectionClosed,
    })
    const pair = createLoopbackPair()
    const connection = server.acceptConnection(pair.server, {
      origin: 'https://example.test',
    })
    const client = new Client({ open: async () => pair.client })
    try {
      await client.connect()
      await client.authenticate({})
      server.disconnectPrincipal('owner')
      connection?.close()
      expect(onConnectionClosed).toHaveBeenCalledExactlyOnceWith({
        id: 'session-1',
        origin: 'https://example.test',
        principal: { id: 'owner' },
      })
      expect(diagnostics).toHaveBeenCalledExactlyOnceWith(
        'connection close notification failed',
        notificationError,
      )
    } finally {
      client.close()
      server.close()
    }
  })

  it('restarts the watchdog on a frame and closes a silent server at the deadline', async () => {
    vi.useFakeTimers()
    const pair = createLoopbackPair()
    const close = vi.fn()
    pair.server.subscribe({
      close,
      message: (text) => {
        const frame = JSON.parse(text)
        if (frame.method === 'handshake')
          pair.server.send(
            JSON.stringify({
              id: frame.id,
              ok: true,
              result: {
                capabilities: { events: [], methods: [] },
                extensions: {},
                heartbeat: { intervalMs: 100, timeoutMs: 10 },
                limits: { maxInFlightRequests: 1, maxMessageBytes: 1024 },
                protocol: 1,
              },
            }),
          )
      },
    })
    const client = new Client({ open: async () => pair.client })
    await client.connect()
    await vi.advanceTimersByTimeAsync(50)
    pair.server.send('{"ctl":"ping"}')
    await vi.advanceTimersByTimeAsync(5109)
    expect(client.state).toBe('ready')
    await vi.advanceTimersByTimeAsync(1)
    expect(client.state).toBe('closed')
    expect(close).toHaveBeenCalledWith({
      kind: 'policy',
      message: 'heartbeat timeout',
    })
  })

  it('backs off retries to the cap and cancels the next retry on close', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const attempts: number[] = []
    const client = new Client({
      autoReconnect: true,
      maxReconnectDelayMs: 12,
      open: async () => {
        attempts.push(Date.now())
        throw new Error('offline')
      },
      reconnectDelayMs: 5,
    })
    await expect(client.connect()).rejects.toThrow('offline')
    await vi.advanceTimersByTimeAsync(39)
    expect(attempts).toEqual([0, 5, 15, 27, 39])
    client.close()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('frees the queue slot on timeout without releasing the active request', async () => {
    vi.useFakeTimers()
    const window = new SendWindow({
      capacity: 1,
      max: 1,
      timeoutMs: 5,
      timers: defaultTimers,
    })
    await window.acquire()
    const timeout = expect(window.acquire()).rejects.toMatchObject({
      code: 'CLIENT_OVERLOADED',
    })
    await vi.advanceTimersByTimeAsync(5)
    await timeout
    expect(window.waiting).toBe(0)
    expect(window.inFlight).toBe(1)
    const next = window.acquire()
    window.release()
    await next
    window.release()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('enforces the negotiated inbound UTF-8 byte limit', async () => {
    const pair = createLoopbackPair()
    const server = new Server({
      allowUnauthenticated: true,
      limits: { maxMessageBytes: 512 },
    })
    server.acceptConnection(pair.server)
    const client = new Client({ open: async () => pair.client })
    await client.connect()
    pair.server.send(JSON.stringify('中'.repeat(170)))
    expect(client.state).toBe('ready')
    pair.server.send(JSON.stringify('中'.repeat(171)))
    expect(client.state).toBe('closed')
    expect(server.connectionCount).toBe(0)
  })

  it.each(['', 'a', 'é', '中', '🙂', '\ud800', '\udc00', 'a🙂\ud800'])(
    'counts UTF-8 budget at the boundary for %j',
    (text) => {
      const bytes = new TextEncoder().encode(text).length
      expect(exceedsByteLimit(text, bytes)).toBe(false)
      expect(exceedsByteLimit(text, bytes - 1)).toBe(true)
    },
  )

  it.each([
    null,
    [],
    { ctl: 'other' },
    { error: { code: 'X', message: '', retryable: 1 }, id: 'x', ok: false },
    { method: 'x' },
    { event: '' },
  ])('ignores malformed envelopes: %j', (frame) => {
    expect(classifyFrame(frame)).toEqual({ kind: 'unknown' })
  })
})
