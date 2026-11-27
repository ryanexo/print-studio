import { afterEach, describe, expect, it, vi } from 'vitest'

import type { TextTransport, TransportListener } from '../src/rpc/transport.js'

import { createBrowserPendingSubmissions } from '../src/adapters/browser/credentials.js'
import { openBrowserWebSocket } from '../src/adapters/browser/websocket.js'
import { closeCodes, toTransportClose } from '../src/adapters/close-codes.js'

const url = 'ws://127.0.0.1:17890/v1'

/** 模拟浏览器的 WebSocket，只在测试中显式触发事件。 */
class MockSocket {
  static readonly OPEN = 1
  static sockets: MockSocket[] = []
  onclose: ((event: { code: number; reason: string }) => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onopen: (() => void) | null = null
  readyState = 0
  readonly sent: string[] = []

  constructor() {
    MockSocket.sockets.push(this)
  }

  close(code?: number, reason?: string): void {
    this.readyState = 3
    this.onclose?.({ code: code ?? 1005, reason: reason ?? '' })
  }

  open(): void {
    this.readyState = 1
    this.onopen?.()
  }

  send(text: string): void {
    this.sent.push(text)
  }
}

/** 打开一条模拟连接并订阅监听器。 */
async function connect(signal = new AbortController().signal) {
  const opening = openBrowserWebSocket(url, signal)
  const socket = MockSocket.sockets.at(-1)
  if (!socket) {
    throw new Error('Mock socket was not created')
  }

  socket.open()
  const transport = await opening
  const listener = { close: vi.fn(), message: vi.fn() }
  transport.subscribe(listener as unknown as TransportListener)
  return { listener, socket, transport }
}

afterEach(() => {
  MockSocket.sockets.length = 0
  vi.unstubAllGlobals()
})

describe('browser WebSocket adapter', () => {
  it('restores the close reason reported by the peer', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const { listener, socket } = await connect()

    socket.onclose?.({ code: 1008, reason: 'Trust revoked' })
    expect(listener.close).toHaveBeenCalledWith({
      kind: 'policy',
      message: 'Trust revoked',
    })
  })

  it('retains the close reason until a listener subscribes', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const opening = openBrowserWebSocket(url, new AbortController().signal)
    const socket = MockSocket.sockets.at(-1)
    if (!socket) {
      throw new Error('Mock socket was not created')
    }
    socket.open()
    socket.onclose?.({ code: 1008, reason: 'Trust revoked' })

    const transport = await opening
    const close = vi.fn()
    transport.subscribe({ close, message() {} })
    expect(close).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(close).toHaveBeenCalledWith({
      kind: 'policy',
      message: 'Trust revoked',
    })
  })

  it('reports no reason for normal and unexplained closes', async () => {
    vi.stubGlobal('WebSocket', MockSocket)

    for (const code of [1000, 1005, 1006]) {
      const { listener, socket } = await connect()
      socket.onclose?.({ code, reason: '' })
      expect(listener.close).toHaveBeenCalledWith(undefined)
    }
  })

  it('closes with the browser code of each category and restores it', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const {
      socket,
      transport,
    }: { socket: MockSocket; transport: TextTransport } = await connect()
    const close = vi.spyOn(socket, 'close')

    transport.close({ kind: 'policy', message: 'Trust revoked' })
    expect(close).toHaveBeenCalledWith(4008, 'Trust revoked')

    for (const codes of [closeCodes.browser, closeCodes.node]) {
      for (const [kind, code] of Object.entries(codes)) {
        expect(toTransportClose({ code, reason: 'why' })).toEqual({
          kind,
          message: 'why',
        })
      }
    }
  })

  it('closes the connection when the peer sends a binary message', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const { listener, socket } = await connect()
    const close = vi.spyOn(socket, 'close')

    socket.onmessage?.({ data: new Blob(['bytes']) })
    expect(close).toHaveBeenCalledWith(4002, 'Text messages only')
    expect(listener.message).not.toHaveBeenCalled()
  })

  it('closes a socket that has not opened when the attempt is aborted', async () => {
    vi.stubGlobal('WebSocket', MockSocket)
    const controller = new AbortController()
    const opening = openBrowserWebSocket(url, controller.signal)
    const socket = MockSocket.sockets.at(-1)
    if (!socket) {
      throw new Error('Mock socket was not created')
    }

    const rejected = expect(opening).rejects.toThrow('aborted')
    controller.abort(new Error('aborted'))
    await rejected
    expect(socket.readyState).toBe(3)
  })
})

describe('browser pending submission storage', () => {
  it('preserves unrelated submissions when another tab writes before the first write commits', () => {
    const entries = new Map<string, string>()
    let beforeWrite: (() => void) | undefined
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      key: (index: number) => [...entries.keys()][index] ?? null,
      get length() {
        return entries.size
      },
      removeItem: (key: string) => entries.delete(key),
      setItem(key: string, value: string) {
        const callback = beforeWrite
        beforeWrite = undefined
        callback?.()
        entries.set(key, value)
      },
    }
    const firstTab = createBrowserPendingSubmissions(url, storage)
    const secondTab = createBrowserPendingSubmissions(url, storage)
    const first = {
      createdAt: 1,
      idempotencyKey: 'first',
      printerName: 'office',
    }
    const second = { ...first, idempotencyKey: 'second' }
    beforeWrite = () => secondTab?.write('trust', second)
    firstTab?.write('trust', first)
    expect(firstTab?.read('trust')).toEqual(
      expect.arrayContaining([first, second]),
    )
    firstTab?.remove('trust', 'first')
    expect(secondTab?.read('trust')).toEqual([second])
  })

  it('reports damaged entries without hiding healthy entries and can replace or remove them', () => {
    const entries = new Map<string, string>()
    const onError = vi.fn()
    const store = createBrowserPendingSubmissions(
      url,
      {
        getItem: (key) => entries.get(key) ?? null,
        key: (index) => [...entries.keys()][index] ?? null,
        get length() {
          return entries.size
        },
        removeItem: (key) => entries.delete(key),
        setItem: (key, value) => entries.set(key, value),
      },
      onError,
    )
    const valid = {
      createdAt: 1,
      idempotencyKey: 'valid',
      printerName: 'office',
    }
    const damaged = { ...valid, idempotencyKey: 'damaged' }
    const key = `print-studio:pending-submission:${JSON.stringify([url, 'trust'])}:"damaged"`
    store?.write('trust', valid)
    entries.set(key, '{invalid json')
    expect(store?.read('trust')).toEqual([valid])
    expect(onError).toHaveBeenCalledTimes(1)
    store?.write('trust', damaged)
    expect(store?.read('trust')).toEqual([valid, damaged])
    entries.set(key, JSON.stringify(valid))
    store?.remove('trust', 'damaged')
    expect(entries.has(key)).toBe(false)
    expect(store?.read('trust')).toEqual([valid])
    expect(onError).toHaveBeenCalledTimes(2)
  })
})
