import { afterEach, describe, expect, it, vi } from 'vitest'

import { DesktopClientError } from '../src/client/errors.ts'
import { SendWindow } from '../src/client/window.ts'
import { ProtocolError } from '../src/protocol/errors.ts'
import { HeartbeatMonitor } from '../src/runtime/heartbeat.ts'
import { InFlightRegistry } from '../src/runtime/inflight.ts'
import {
  BackoffSequence,
  Cancellable,
  defaultTimers,
} from '../src/runtime/timers.ts'
import { createLoopbackPair } from '../src/transport/loopback.ts'
import { exceedsByteLimit } from '../src/transport/utf8.ts'

afterEach(() => {
  vi.useRealTimers()
})

const makeWindow = (
  overrides: Partial<ConstructorParameters<typeof SendWindow>[0]> = {},
) =>
  new SendWindow({
    capacity: 4,
    max: 2,
    timeoutMs: 50,
    timers: defaultTimers,
    ...overrides,
  })

describe('send window', () => {
  it('grants slots below the maximum and tracks counts', async () => {
    const window = makeWindow()
    const first = window.acquire()
    const second = window.acquire()
    expect(window.inFlight).toBe(2)
    expect(window.currentMax).toBe(2)
    const third = window.acquire()
    expect(window.waiting).toBe(1)
    window.release()
    await third
    expect(window.inFlight).toBe(2)
    window.release()
    window.release()
    await first
    await second
    expect(window.inFlight).toBe(0)
    expect(window.waiting).toBe(0)
  })

  it('wakes waiters in FIFO order', async () => {
    const window = makeWindow({ max: 1 })
    const held = window.acquire()
    const order: number[] = []
    const first = window.acquire().then(() => {
      order.push(1)
    })
    const second = window.acquire().then(() => {
      order.push(2)
    })
    window.release()
    await first
    expect(order).toEqual([1])
    window.release()
    await second
    expect(order).toEqual([1, 2])
    await held
  })

  it('rejects immediately when the queue is full', async () => {
    const window = makeWindow({ capacity: 1, max: 1 })
    const held = window.acquire()
    const queued = window.acquire()
    const overflow = await window.acquire().catch((error: unknown) => error)
    expect(overflow).toBeInstanceOf(DesktopClientError)
    expect(overflow).toMatchObject({ code: 'CLIENT_OVERLOADED' })
    expect(window.waiting).toBe(1)
    window.release()
    await queued
    window.release()
    await held
  })

  it('cancels a queued acquire on abort without leaking the slot', async () => {
    const window = makeWindow({ max: 1 })
    const held = window.acquire()
    const controller = new AbortController()
    const waiter = window.acquire(controller.signal)
    expect(window.waiting).toBe(1)
    controller.abort()
    await expect(waiter).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    expect(window.waiting).toBe(0)
    window.release()
    await held
    expect(window.inFlight).toBe(0)
  })

  it('rejects an already aborted acquire without queuing', async () => {
    const window = makeWindow()
    const controller = new AbortController()
    controller.abort()
    await expect(window.acquire(controller.signal)).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    })
    expect(window.inFlight).toBe(0)
  })

  it('floors setMax at one and truncates fractions', () => {
    const window = makeWindow()
    window.setMax(0)
    expect(window.currentMax).toBe(1)
    window.setMax(2.9)
    expect(window.currentMax).toBe(2)
  })

  it('pumps waiters when the maximum increases', async () => {
    const window = makeWindow({ max: 1 })
    const held = window.acquire()
    const waiter = window.acquire()
    window.setMax(2)
    await waiter
    expect(window.inFlight).toBe(2)
    window.release()
    window.release()
    await held
  })

  it('keeps held slots when the maximum decreases', async () => {
    const window = makeWindow({ max: 2 })
    const first = window.acquire()
    const second = window.acquire()
    window.setMax(1)
    expect(window.currentMax).toBe(1)
    expect(window.inFlight).toBe(2)
    window.release()
    const queued = window.acquire()
    window.release()
    await queued
    expect(window.inFlight).toBe(1)
    window.release()
    expect(window.inFlight).toBe(0)
    await first
    await second
  })

  it('rejects waiters on dispose and stays usable afterwards', async () => {
    const window = makeWindow({ max: 1 })
    const held = window.acquire()
    const waiter = window.acquire()
    window.dispose()
    await expect(waiter).rejects.toMatchObject({ code: 'CLOSED' })
    expect(window.waiting).toBe(0)
    const fresh = window.acquire()
    window.release()
    await fresh
    await held
  })

  it('ignores releases without holders', async () => {
    const window = makeWindow()
    window.release()
    window.release()
    expect(window.inFlight).toBe(0)
    await window.acquire()
    expect(window.inFlight).toBe(1)
  })
})

describe('in-flight registry', () => {
  it('bounds registrations and reports lookups', () => {
    const registry = new InFlightRegistry<string>(2)
    expect(registry.size).toBe(0)
    expect(registry.add('a', 'first')).toBe(true)
    expect(registry.add('a', 'duplicate')).toBe(false)
    expect(registry.add('b', 'second')).toBe(true)
    expect(registry.add('c', 'third')).toBe(false)
    expect(registry.get('a')).toBe('first')
    expect(registry.remove('a')).toBe('first')
    expect(registry.remove('a')).toBeUndefined()
    expect(registry.get('b')).toBe('second')
    expect(registry.size).toBe(1)
  })

  it('drains entries before running clear cleanups', () => {
    const registry = new InFlightRegistry<number>(4)
    registry.add('a', 1)
    registry.add('b', 2)
    const calls: string[] = []
    registry.clear((id, entry) => {
      expect(registry.size).toBe(0)
      calls.push(`${id}=${entry}`)
    })
    expect(calls).toEqual(['a=1', 'b=2'])
    expect(registry.get('a')).toBeUndefined()
  })
})

describe('backoff sequence', () => {
  it('doubles delays up to the cap and resets', () => {
    const sequence = new BackoffSequence(5, 12)
    expect(sequence.next()).toBe(5)
    expect(sequence.next()).toBe(10)
    expect(sequence.next()).toBe(12)
    expect(sequence.next()).toBe(12)
    sequence.reset()
    expect(sequence.next()).toBe(5)
  })

  it('keeps a constant delay when capped at the initial value', () => {
    const sequence = new BackoffSequence(7, 7)
    expect(sequence.next()).toBe(7)
    expect(sequence.next()).toBe(7)
  })

  it('rejects a cap below the initial delay', () => {
    expect(() => new BackoffSequence(10, 5)).toThrow(RangeError)
  })
})

describe('cancellable timer', () => {
  it('fires once at the deadline', async () => {
    vi.useFakeTimers()
    const fired = vi.fn()
    const timer = new Cancellable(defaultTimers, 10, fired)
    await vi.advanceTimersByTimeAsync(9)
    expect(fired).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(fired).toHaveBeenCalledTimes(1)
    timer.cancel()
    timer.cancel()
    await vi.advanceTimersByTimeAsync(20)
    expect(fired).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('never fires after cancellation', async () => {
    vi.useFakeTimers()
    const fired = vi.fn()
    const timer = new Cancellable(defaultTimers, 10, fired)
    timer.cancel()
    await vi.advanceTimersByTimeAsync(50)
    expect(fired).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('heartbeat monitor', () => {
  const noop = () => {}

  it('sends the first probe within the interval window', async () => {
    vi.useFakeTimers()
    const ping = vi.fn()
    new HeartbeatMonitor({ intervalMs: 20, timeoutMs: 30 }, defaultTimers, {
      onTimeout: noop,
      ping,
    })
    await vi.advanceTimersByTimeAsync(9)
    expect(ping).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(11)
    expect(ping).toHaveBeenCalled()
  })

  it('times out a silent peer and stops probing', async () => {
    vi.useFakeTimers()
    const ping = vi.fn()
    const onTimeout = vi.fn()
    new HeartbeatMonitor({ intervalMs: 10, timeoutMs: 20 }, defaultTimers, {
      onTimeout,
      ping,
    })
    await vi.advanceTimersByTimeAsync(10)
    expect(ping).toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(14)
    expect(onTimeout).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6)
    expect(onTimeout).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30)
    expect(onTimeout).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('confirms a probe on any received frame', async () => {
    vi.useFakeTimers()
    const ping = vi.fn()
    const onTimeout = vi.fn()
    const monitor = new HeartbeatMonitor(
      { intervalMs: 10, timeoutMs: 20 },
      defaultTimers,
      { onTimeout, ping },
    )
    await vi.advanceTimersByTimeAsync(10)
    monitor.onFrame()
    await vi.advanceTimersByTimeAsync(24)
    expect(onTimeout).not.toHaveBeenCalled()
    expect(ping).toHaveBeenCalledTimes(3)
    monitor.onFrame()
    monitor.stop()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(40)
    expect(onTimeout).not.toHaveBeenCalled()
    expect(ping).toHaveBeenCalledTimes(3)
  })
})

describe('loopback transport', () => {
  it('delivers messages in both directions', () => {
    const pair = createLoopbackPair()
    const receivedByClient: string[] = []
    const receivedByServer: string[] = []
    pair.client.subscribe({
      close: () => {},
      message: (text) => receivedByClient.push(text),
    })
    pair.server.subscribe({
      close: () => {},
      message: (text) => receivedByServer.push(text),
    })
    pair.client.send('ping')
    pair.server.send('pong')
    expect(receivedByServer).toEqual(['ping'])
    expect(receivedByClient).toEqual(['pong'])
  })

  it('drops messages sent before subscription', () => {
    const pair = createLoopbackPair()
    expect(() => pair.client.send('lost')).not.toThrow()
    const received: string[] = []
    pair.server.subscribe({
      close: () => {},
      message: (text) => received.push(text),
    })
    pair.client.send('kept')
    expect(received).toEqual(['kept'])
  })

  it('throws when sending on a closed side', () => {
    const pair = createLoopbackPair()
    pair.disconnect()
    expect(() => pair.client.send('x')).toThrow('Transport closed')
    expect(() => pair.server.send('x')).toThrow('Transport closed')
  })

  it('notifies both sides on disconnect with the reason', () => {
    const pair = createLoopbackPair()
    const closed: unknown[] = []
    pair.client.subscribe({
      close: (reason) => closed.push(reason),
      message: () => {},
    })
    pair.server.subscribe({
      close: (reason) => closed.push(reason),
      message: () => {},
    })
    pair.disconnect({ kind: 'policy', message: 'dropped' })
    expect(closed).toEqual([
      { kind: 'policy', message: 'dropped' },
      { kind: 'policy', message: 'dropped' },
    ])
    expect(() => pair.disconnect()).not.toThrow()
    expect(closed).toHaveLength(2)
  })

  it('closes the peer when one side closes and stays idempotent', () => {
    const pair = createLoopbackPair()
    const clientClosed: unknown[] = []
    const serverClosed: unknown[] = []
    pair.client.subscribe({
      close: (reason) => clientClosed.push(reason),
      message: () => {},
    })
    pair.server.subscribe({
      close: (reason) => serverClosed.push(reason),
      message: () => {},
    })
    pair.client.close({ kind: 'protocol', message: 'bye' })
    expect(clientClosed).toEqual([{ kind: 'protocol', message: 'bye' }])
    expect(serverClosed).toEqual([{ kind: 'protocol', message: 'bye' }])
    expect(() => pair.server.send('x')).toThrow('Transport closed')
    pair.client.close({ kind: 'policy', message: 'again' })
    expect(clientClosed).toHaveLength(1)
  })

  it('replaces the listener on resubscribe', () => {
    const pair = createLoopbackPair()
    const first: string[] = []
    const second: string[] = []
    const unsubscribe = pair.server.subscribe({
      close: () => {},
      message: (text) => first.push(text),
    })
    pair.server.subscribe({
      close: () => {},
      message: (text) => second.push(text),
    })
    unsubscribe()
    pair.client.send('hello')
    expect(first).toEqual([])
    expect(second).toEqual(['hello'])
    pair.client.send('again')
    expect(second).toEqual(['hello', 'again'])
  })
})

describe('utf8 byte budget', () => {
  it.each([
    ['empty text with a zero limit', '', 0, false],
    ['single byte with a zero limit', 'a', 0, true],
    ['ascii shortcut band', 'a'.repeat(10), 30, false],
    ['ascii just under the band', 'a'.repeat(10), 29, false],
    ['multibyte shortcut boundary', '中'.repeat(10), 30, false],
    ['multibyte just over the boundary', '中'.repeat(10), 29, true],
    ['astral symbol under budget', '🙂', 3, true],
    ['astral symbol at budget', '🙂', 4, false],
    ['lone high surrogate under budget', '\ud800', 2, true],
    ['lone high surrogate at budget', '\ud800', 3, false],
    ['mixed content over budget', 'a中', 3, true],
    ['mixed content at budget', 'a中', 4, false],
    ['mixed astral over budget', 'a中🙂', 7, true],
    ['mixed astral at budget', 'a中🙂', 8, false],
  ])('counts %s', (_label, text, limit, expected) => {
    expect(exceedsByteLimit(text, limit)).toBe(expected)
  })

  it('matches the encoder for representative strings', () => {
    for (const text of [
      'hello',
      '中'.repeat(100),
      'a🙂b\ud800c',
      JSON.stringify({ k: 1 }),
    ]) {
      expect(
        exceedsByteLimit(text, new TextEncoder().encode(text).length),
      ).toBe(false)
      expect(
        exceedsByteLimit(text, new TextEncoder().encode(text).length - 1),
      ).toBe(true)
    }
  })
})

describe('protocol error wiring', () => {
  it('carries the retry semantics onto the wire', () => {
    const error = new ProtocolError('HOST_BUSY', 'busy', 250, true)
    expect(error.toWire()).toEqual({
      code: 'HOST_BUSY',
      message: 'busy',
      retryable: true,
      retryAfterMs: 250,
    })
    const minimal = new ProtocolError('INTERNAL_ERROR')
    expect(minimal.toWire()).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'INTERNAL_ERROR',
      retryable: undefined,
      retryAfterMs: undefined,
    })
  })
})
