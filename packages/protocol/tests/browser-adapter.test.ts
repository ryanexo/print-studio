import { getEventListeners } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createWebSocketOpener } from '../src/adapters/browser/websocket'

function openSocket() {
  const close = vi.fn()
  const socket = {
    bufferedAmount: 0,
    close,
    onclose: null as ((event: { code: number; reason: string }) => void) | null,
    onerror: null as (() => void) | null,
    onopen: null as (() => void) | null,
    readyState: 1,
    send: vi.fn(),
  }
  class Socket {
    static OPEN = 1
    constructor() {
      return socket
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const controller = new AbortController()
  const opening = createWebSocketOpener('ws://localhost', {
    timeoutMs: 10,
  })(controller.signal)
  return { close, controller, opening, socket }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('browser WebSocket lifecycle', () => {
  it.each(['timeout', 'error', 'abort'])(
    'detaches the abort listener on opening %s',
    async (end) => {
      vi.useFakeTimers()
      const { close, controller, opening, socket } = openSocket()
      const rejected = expect(opening).rejects.toThrow()
      if (end === 'error') socket.onerror?.()
      if (end === 'abort') controller.abort()
      if (end === 'timeout') await vi.advanceTimersByTimeAsync(10)
      await rejected
      expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
      expect(close).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it('closes with a browser-permitted code and reports the reason locally', async () => {
    const { close: closeSocket, opening, socket } = openSocket()
    socket.onopen?.()
    const transport = await opening
    const close = vi.fn()
    transport.subscribe({ close, message: vi.fn() })
    transport.close({ kind: 'protocol', message: 'invalid frame' })
    expect(closeSocket).toHaveBeenCalledWith()
    expect(close).toHaveBeenCalledWith({
      kind: 'protocol',
      message: 'invalid frame',
    })
  })

  it('reports the current socket buffer without applying an adapter budget', async () => {
    const { opening, socket } = openSocket()
    socket.onopen?.()
    const transport = await opening
    expect(transport.bufferedBytes()).toBe(0)
    socket.bufferedAmount = 123
    expect(transport.bufferedBytes()).toBe(123)
    transport.send('中🙂')
    expect(socket.send).toHaveBeenCalledExactlyOnceWith('中🙂')
    transport.close()
  })

  it.each(['local', 'remote', 'abort'])(
    'releases an open connection on %s close',
    async (end) => {
      const { controller, opening, socket } = openSocket()
      socket.onopen?.()
      const transport = await opening
      const close = vi.fn()
      transport.subscribe({ close, message: vi.fn() })
      if (end === 'local') transport.close()
      if (end === 'remote') socket.onclose?.({ code: 1000, reason: '' })
      if (end === 'abort') controller.abort()
      expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
      controller.abort()
      transport.close()
      expect(close).toHaveBeenCalledTimes(1)
      expect(() => transport.send('x')).toThrow()
    },
  )
})
