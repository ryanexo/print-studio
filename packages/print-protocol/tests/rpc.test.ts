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
    const first = client.invoke(double, { value: 2 })
    const second = client.invoke(double, { value: 3 })
    peer.send(JSON.stringify({ id: ids[1], ok: true, result: 6 }))
    peer.send(JSON.stringify({ id: ids[0], ok: true, result: 4 }))
    await expect(Promise.all([first, second])).resolves.toEqual([4, 6])

    const expired = expect(
      client.invoke(double, { value: 2 }, 100),
    ).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(100)
    await expired
    peer.send(JSON.stringify({ id: ids[2], ok: true, result: 4 }))
    expect(onClose).not.toHaveBeenCalled()

    const pending = expect(
      client.invoke(double, { value: 3 }),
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
      client.invoke(double, { value: 2 }),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
    const second = expect(
      client.invoke(double, { value: 3 }),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
    peer.send(JSON.stringify({ id: ids[0], ok: true, result: {} }))
    await Promise.all([first, second])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
