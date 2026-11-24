import { afterEach, describe, expect, it, vi } from 'vitest'

import { integer, record } from '../src/protocol/decode.js'
import { parseRequest } from '../src/protocol/envelope.js'
import { ProtocolError } from '../src/protocol/errors.js'
import { defineProcedure } from '../src/protocol/procedure.js'
import { createRpcClient } from '../src/rpc/client.js'
import { createHandlerBinder, createRpcDispatcher } from '../src/rpc/server.js'
import { memoryTransport } from './transport.js'

const double = defineProcedure(
  'test.double',
  'authenticated',
  (value) => {
    return { value: integer(record(value).value) }
  },
  (value) => integer(value),
)

const blob = defineProcedure(
  'test.blob',
  'authenticated',
  (value) => record(value),
  (value) => value,
)

const immediate = { timeout: 1000 }

afterEach(() => vi.useRealTimers())

describe('RPC over text transport', () => {
  it('registers a typed procedure and maps authorization, input and output failures at their boundaries', async () => {
    const handler = vi.fn(async ({ value }: { value: number }) => value * 2)
    const report = vi.fn()
    const bind = createHandlerBinder<{
      authenticated: string
      handshake: null
      negotiated: null
    }>()
    const dispatch = createRpcDispatcher(
      { [double.name]: bind(double, handler) },
      report,
    )
    const authenticated = vi.fn(() => 'trust-1')
    const access = {
      authenticated,
      handshake: () => null,
      negotiated: () => null,
    }
    const good = JSON.stringify({
      id: '1',
      method: double.name,
      params: { value: 2 },
    })

    authenticated.mockImplementationOnce(() => {
      throw new ProtocolError('AUTHENTICATION_REQUIRED')
    })
    await expect(dispatch(good, access)).resolves.toMatchObject({
      response: { error: { code: 'AUTHENTICATION_REQUIRED' }, id: '1' },
    })
    await expect(
      dispatch(
        JSON.stringify({ id: '2', method: double.name, params: {} }),
        access,
      ),
    ).resolves.toMatchObject({
      response: { error: { code: 'INVALID_PARAMS' }, id: '2' },
    })
    expect(handler).not.toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()

    await expect(dispatch(good, access)).resolves.toEqual({
      response: { id: '1', ok: true, result: 4 },
    })
    expect(handler).toHaveBeenCalledWith({ value: 2 }, 'trust-1')
    handler.mockResolvedValueOnce(-1)
    await expect(dispatch(good, access)).resolves.toMatchObject({
      response: { error: { code: 'INTERNAL_ERROR' }, id: '1' },
    })
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Invalid result for test.double' }),
    )

    await expect(
      dispatch(
        JSON.stringify({ id: '3', method: 'constructor', params: {} }),
        access,
      ),
    ).resolves.toMatchObject({
      response: { error: { code: 'METHOD_NOT_FOUND' } },
    })
    await expect(dispatch('{}', access)).resolves.toMatchObject({
      close: { kind: 'protocol' },
    })
  })

  it('associates out-of-order results and releases pending requests on timeout and disconnect', async () => {
    vi.useFakeTimers()
    const [transport, peer] = memoryTransport()
    const onClose = vi.fn()
    const client = createRpcClient(transport, onClose)
    const ids: string[] = []
    peer.subscribe({
      close() {},
      message(text) {
        ids.push(parseRequest(JSON.parse(text)).id)
      },
    })
    const first = client.invoke(double, { value: 2 }, immediate)
    const second = client.invoke(double, { value: 3 }, immediate)
    peer.send(JSON.stringify({ id: ids[1], ok: true, result: 6 }))
    peer.send(JSON.stringify({ id: ids[0], ok: true, result: 4 }))
    await expect(Promise.all([first, second])).resolves.toEqual([4, 6])

    const expired = expect(
      client.invoke(double, { value: 2 }, { timeout: 100 }),
    ).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(100)
    await expired
    peer.send(JSON.stringify({ id: ids[2], ok: true, result: 4 }))
    expect(onClose).not.toHaveBeenCalled()

    const pending = expect(
      client.invoke(double, { value: 3 }, immediate),
    ).rejects.toMatchObject({ code: 'disconnected' })
    peer.close()
    await pending
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('closes a connection with an invalid result and fails all its pending work', async () => {
    vi.useFakeTimers()
    const [transport, peer] = memoryTransport()
    const onClose = vi.fn()
    const client = createRpcClient(transport, onClose)
    const ids: string[] = []
    peer.subscribe({
      close() {},
      message(text) {
        ids.push(parseRequest(JSON.parse(text)).id)
      },
    })
    const first = expect(
      client.invoke(double, { value: 2 }, immediate),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
    const second = expect(
      client.invoke(double, { value: 3 }, immediate),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
    peer.send(JSON.stringify({ id: ids[0], ok: true, result: {} }))
    await Promise.all([first, second])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rejects invalid parameters and oversized requests locally and keeps the connection', async () => {
    const [transport, peer] = memoryTransport()
    const sent: string[] = []
    peer.subscribe({
      close() {},
      message(text) {
        sent.push(text)
      },
    })
    const onClose = vi.fn()
    const client = createRpcClient(transport, onClose)
    const circular: Record<string, unknown> = {}
    circular.self = circular

    await expect(client.invoke(double, {}, immediate)).rejects.toMatchObject({
      code: 'invalidParams',
    })
    await expect(
      client.invoke(blob, circular, immediate),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await expect(
      client.invoke(double, { value: 2 }, { maxBytes: 10, timeout: 1000 }),
    ).rejects.toMatchObject({ code: 'tooLarge' })
    expect(sent).toEqual([])
    expect(onClose).not.toHaveBeenCalled()

    const reply = client.invoke(
      double,
      { value: 2 },
      { maxBytes: 64, timeout: 1000 },
    )
    const request = parseRequest(JSON.parse(sent[0]))
    peer.send(JSON.stringify({ id: request.id, ok: true, result: 4 }))
    await expect(reply).resolves.toBe(4)
  })

  it('queues requests beyond the in-flight limit and starts their timeout once sent', async () => {
    vi.useFakeTimers()
    const [transport, peer] = memoryTransport()
    const client = createRpcClient(transport, vi.fn())
    const ids: string[] = []
    peer.subscribe({
      close() {},
      message(text) {
        ids.push(parseRequest(JSON.parse(text)).id)
      },
    })
    const limited = { maxInFlight: 1, timeout: 1000 }

    const first = client.invoke(double, { value: 2 }, limited)
    const second = client.invoke(double, { value: 3 }, limited)
    expect(ids).toHaveLength(1)

    // 排队期间不计时，发出后才开始计算超时。
    await vi.advanceTimersByTimeAsync(900)
    peer.send(JSON.stringify({ id: ids[0], ok: true, result: 4 }))
    await expect(first).resolves.toBe(4)
    expect(ids).toHaveLength(2)

    await vi.advanceTimersByTimeAsync(900)
    peer.send(
      JSON.stringify({
        error: { code: 'INTERNAL_ERROR', message: 'Request failed' },
        id: ids[1],
        ok: false,
      }),
    )
    await expect(second).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps later requests behind queued requests with a stricter limit', async () => {
    const [transport, peer] = memoryTransport()
    const client = createRpcClient(transport, vi.fn())
    const ids: string[] = []
    peer.subscribe({
      close() {},
      message(text) {
        ids.push(parseRequest(JSON.parse(text)).id)
      },
    })

    const limited = { maxInFlight: 1, timeout: 1000 }
    const first = client.invoke(double, { value: 2 }, limited)
    const second = client.invoke(double, { value: 3 }, limited)
    const third = client.invoke(double, { value: 4 }, immediate)
    expect(ids).toEqual(['0'])

    peer.send(JSON.stringify({ id: ids[0], ok: true, result: 4 }))
    expect(ids).toEqual(['0', '1', '2'])
    peer.send(JSON.stringify({ id: ids[1], ok: true, result: 6 }))
    peer.send(JSON.stringify({ id: ids[2], ok: true, result: 8 }))
    await expect(Promise.all([first, second, third])).resolves.toEqual([
      4, 6, 8,
    ])
  })

  it('fails queued requests with the error that closes the connection', async () => {
    const [transport, peer] = memoryTransport()
    const client = createRpcClient(transport, vi.fn())
    peer.subscribe({ close() {}, message() {} })
    const limited = { maxInFlight: 1, timeout: 1000 }
    const reason = new Error('disposed')

    const first = expect(
      client.invoke(double, { value: 2 }, limited),
    ).rejects.toBe(reason)
    const second = expect(
      client.invoke(double, { value: 3 }, limited),
    ).rejects.toBe(reason)
    client.close(reason)
    await Promise.all([first, second])
  })
})
