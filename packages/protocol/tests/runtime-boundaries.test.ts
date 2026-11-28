import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProtocolClient } from '../src/client/runtime.ts'
import { SendWindow } from '../src/client/window.ts'
import { classifyMessage } from '../src/protocol/envelope.ts'
import { defaultTimers } from '../src/runtime/timers.ts'
import { ProtocolServer } from '../src/server/service.ts'
import { createLoopbackPair } from '../src/transport/loopback.ts'
import { exceedsByteLimit } from '../src/transport/utf8.ts'

afterEach(() => {
  vi.useRealTimers()
})

describe('runtime boundaries', () => {
  it('closes a silent peer after its heartbeat probe expires', async () => {
    vi.useFakeTimers()
    const server = new ProtocolServer({
      allowUnauthenticated: true,
      heartbeat: { intervalMs: 20, timeoutMs: 30 },
    })
    const pair = createLoopbackPair()
    const close = vi.fn()
    const message = vi.fn()
    pair.client.subscribe({ close, message })
    server.handleConnection(pair.server)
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
                protocol: 2,
              },
            }),
          )
      },
    })
    const client = new ProtocolClient({ open: async () => pair.client })
    await client.connect()
    await vi.advanceTimersByTimeAsync(50)
    pair.server.send('{"ctl":"ping"}')
    await vi.advanceTimersByTimeAsync(5109)
    expect(client.currentState).toBe('ready')
    await vi.advanceTimersByTimeAsync(1)
    expect(client.currentState).toBe('closed')
    expect(close).toHaveBeenCalledWith({
      kind: 'policy',
      message: 'heartbeat timeout',
    })
  })

  it('backs off retries to the cap and cancels the next retry on close', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const attempts: number[] = []
    const client = new ProtocolClient({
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
    const server = new ProtocolServer({
      allowUnauthenticated: true,
      limits: { maxMessageBytes: 512 },
    })
    server.handleConnection(pair.server)
    const client = new ProtocolClient({ open: async () => pair.client })
    await client.connect()
    pair.server.send(JSON.stringify('中'.repeat(170)))
    expect(client.currentState).toBe('ready')
    pair.server.send(JSON.stringify('中'.repeat(171)))
    expect(client.currentState).toBe('closed')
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
    expect(classifyMessage(frame)).toEqual({ kind: 'unknown' })
  })
})
