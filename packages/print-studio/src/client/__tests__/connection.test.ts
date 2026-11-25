// @vitest-environment jsdom
import {
  DEFAULT_SERVICE_LIMITS,
  PROTOCOL_VERSION,
} from '@printstack/print-protocol'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { createPrintConnection } from '@/client'

class MockSocket {
  static readonly CLOSED = 3
  static readonly CONNECTING = 0
  static jobWatchSupported = true
  static readonly OPEN = 1
  static readonly sockets: MockSocket[] = []
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onopen: (() => void) | null = null
  readyState = MockSocket.CONNECTING
  readonly sent: {
    id: string
    method: string
    params: Record<string, unknown>
  }[] = []

  constructor(readonly url: string) {
    MockSocket.sockets.push(this)
  }

  addEventListener(name: string, listener: () => void): void {
    if (name === 'close') {
      const previous = this.onclose
      this.onclose = (event) => {
        previous?.(event)
        listener()
      }
    }
  }

  close(code = 1000, reason = ''): void {
    this.readyState = MockSocket.CLOSED
    this.onclose?.({ code, reason })
  }

  open(): void {
    this.readyState = MockSocket.OPEN
    this.onopen?.()
  }

  publishJobChange(): void {
    this.onmessage?.({
      data: JSON.stringify({ event: 'jobs.changed', params: {} }),
    })
  }

  send(raw: string): void {
    const message = JSON.parse(raw) as (typeof this.sent)[number]
    this.sent.push(message)
    if (!MockSocket.jobWatchSupported && message.method === 'jobs.watch') {
      queueMicrotask(() => {
        this.onmessage?.({
          data: JSON.stringify({
            error: { code: 'METHOD_NOT_FOUND', message: 'Unknown method' },
            id: message.id,
            ok: false,
          }),
        })
      })
      return
    }
    let result: unknown = {}
    if (message.method === 'hello') {
      result = {
        limits: DEFAULT_SERVICE_LIMITS,
        name: 'Print Studio',
        protocol: PROTOCOL_VERSION,
        version: '0.1.0',
      }
    } else if (message.method === 'pair') {
      result = { token: 'credential', trustId: 'trust-1' }
    } else if (message.method === 'authenticate') {
      result = { trustId: 'trust-1' }
    } else if (message.method === 'printers.list') {
      result = [
        {
          description: '',
          displayName: 'Office printer',
          isDefault: true,
          name: 'office',
        },
      ]
    }
    queueMicrotask(() => {
      this.onmessage?.({
        data: JSON.stringify({ id: message.id, ok: true, result }),
      })
    })
  }
}

afterEach(() => {
  MockSocket.sockets.length = 0
  MockSocket.jobWatchSupported = true
  document.body.replaceChildren()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('print connection', () => {
  it('shares one connection between standalone and embedded views and closes them independently', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const connection = createPrintConnection({ autoReconnect: false })
    const container = document.createElement('div')
    const retained = document.createElement('span')
    container.append(retained)
    document.body.append(container)
    const modal = connection.open()
    const embedded = connection.open({ container })
    await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(1))
    const socket = MockSocket.sockets[0]

    expect(MockSocket.sockets).toHaveLength(1)
    expect(
      modal.element.shadowRoot?.querySelector('[role="dialog"]'),
    ).toBeTruthy()
    expect(
      embedded.element.shadowRoot?.querySelector('[role="region"]'),
    ).toBeTruthy()
    socket.open()
    await vi.waitFor(() =>
      expect(connection.getStatus().state).toBe('pairing-required'),
    )
    await nextTick()

    const root = modal.element.shadowRoot
    const input = root?.querySelector<HTMLInputElement>('input')
    const form = root?.querySelector('form')
    expect(input).toBeTruthy()
    expect(form).toBeTruthy()
    if (!input || !form) {
      throw new Error('Missing pairing form')
    }
    input.value = '123456'
    input.dispatchEvent(new Event('input'))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await vi.waitFor(() =>
      expect(connection.getStatus().state).toBe('connected'),
    )
    await vi.waitFor(() =>
      expect(root?.textContent).toContain('Office printer'),
    )
    await vi.waitFor(() =>
      expect(embedded.element.shadowRoot?.textContent).toContain(
        'Office printer',
      ),
    )
    expect(
      socket.sent.filter((message) => message.method === 'pair'),
    ).toHaveLength(1)

    modal.close()
    modal.close()
    expect(modal.element.isConnected).toBe(false)
    expect(embedded.element.isConnected).toBe(true)
    expect(connection.getStatus().state).toBe('connected')
    connection.dispose()
    expect(embedded.element.isConnected).toBe(false)
    expect(retained.isConnected).toBe(true)
    expect(socket.readyState).toBe(MockSocket.CLOSED)
    expect(() => connection.open()).toThrow()
  })

  it('exposes state without mounting a designer or view', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const connection = createPrintConnection({ autoReconnect: false })
    const states: string[] = []
    const unsubscribe = connection.subscribe((snapshot) =>
      states.push(snapshot.state),
    )
    const opening = connection.connect()
    await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(1))
    MockSocket.sockets[0].open()
    await opening
    expect(MockSocket.sockets[0].sent[0]).toMatchObject({
      method: 'hello',
      params: { protocol: PROTOCOL_VERSION },
    })
    expect(states).toEqual(['disconnected', 'connecting', 'pairing-required'])
    await connection.pair('123456', 'alice')
    expect(connection.getStatus().state).toBe('connected')
    expect(await connection.listPrinters()).toHaveLength(1)
    unsubscribe()
    connection.dispose()
    expect(states.at(-1)).toBe('connected')
    expect(document.querySelector('[data-print-studio-connection]')).toBeNull()
  })

  it('cleans up pending connection work and rejects reuse after disposal', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', MockSocket)
    const connection = createPrintConnection()
    const opening = connection.connect()
    const rejected = expect(opening).rejects.toThrow()
    connection.dispose()
    await rejected
    expect(vi.getTimerCount()).toBe(0)
    await expect(connection.reconnect()).rejects.toThrow()
    expect(() => connection.subscribe(() => {})).toThrow()
  })

  it('restores job notifications across reconnect and releases them on unwatch', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const onJobChanged = vi.fn()
    const connection = createPrintConnection({
      autoReconnect: false,
      onJobChanged,
    })
    try {
      const opening = connection.connect()
      await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(1))
      MockSocket.sockets[0].open()
      await opening
      await connection.pair('123456')
      await connection.watchJobs()
      MockSocket.sockets[0].publishJobChange()
      expect(onJobChanged).toHaveBeenCalledTimes(1)

      const reconnecting = connection.reconnect()
      await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(2))
      const socket = MockSocket.sockets[1]
      socket.open()
      await reconnecting
      await vi.waitFor(() => expect(onJobChanged).toHaveBeenCalledTimes(2))
      expect(socket.sent.map(({ method }) => method)).toContain('jobs.watch')
      socket.publishJobChange()
      expect(onJobChanged).toHaveBeenCalledTimes(3)

      await connection.unwatchJobs()
      socket.publishJobChange()
      expect(onJobChanged).toHaveBeenCalledTimes(3)
    } finally {
      connection.dispose()
    }
  })

  it('polls through the job notification callback when push is unavailable', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    MockSocket.jobWatchSupported = false
    const onJobChanged = vi.fn()
    const connection = createPrintConnection({
      autoReconnect: false,
      onJobChanged,
    })
    try {
      const opening = connection.connect()
      await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(1))
      MockSocket.sockets[0].open()
      await opening
      await connection.pair('123456')
      vi.useFakeTimers()
      const watching = connection.watchJobs()
      await vi.advanceTimersByTimeAsync(0)
      await watching
      await vi.advanceTimersByTimeAsync(2000)
      expect(onJobChanged).toHaveBeenCalledTimes(1)
      await connection.unwatchJobs()
      await vi.advanceTimersByTimeAsync(2000)
      expect(onJobChanged).toHaveBeenCalledTimes(1)
    } finally {
      connection.dispose()
    }
  })

  it('coalesces concurrent reconnect requests on the same socket', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const connection = createPrintConnection({ autoReconnect: false })
    const opening = connection.connect()
    await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(1))
    MockSocket.sockets[0].open()
    await opening
    const first = connection.reconnect()
    const second = connection.reconnect()
    expect(second).toBe(first)
    await vi.waitFor(() => expect(MockSocket.sockets).toHaveLength(2))
    MockSocket.sockets[1].open()
    await Promise.all([first, second])
    expect(connection.getStatus().state).toBe('pairing-required')
    connection.dispose()
  })

  it('displays discovery failures and allows closing with Escape', async () => {
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          throw new Error('Invalid address')
        }
      },
    )
    const connection = createPrintConnection({ autoReconnect: false })
    const view = connection.open()
    await vi.waitFor(() => {
      expect(
        view.element.shadowRoot?.querySelector('[role="alert"]')?.textContent,
      ).toBe('Invalid address')
    })
    view.element.shadowRoot
      ?.querySelector('[role="dialog"]')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }),
      )
    expect(view.element.isConnected).toBe(false)
    connection.dispose()
  })
})
