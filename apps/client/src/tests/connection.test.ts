import { describe, expect, test, vi } from 'vitest'

import type { ConnectionConfig } from '../shared/contracts'

import {
  DEFAULT_CONNECTION_CONFIG,
  parseConnectionConfig,
} from '../main/core/config'
import { manageConnection } from '../main/services/connection'

function createListener(config: ConnectionConfig) {
  return {
    close: vi.fn(async () => undefined),
    createPairing: vi.fn(),
    info() {
      return {
        config,
        connections: 0,
        lastHeartbeat: null,
        pairing: null,
        trusts: [],
        url: `ws://${config.host}:${config.port}/v1`,
      }
    },
    revoke: vi.fn(),
  }
}

const initial = DEFAULT_CONNECTION_CONFIG
const updated = { ...initial, port: initial.port + 1 }

describe('desktop connection configuration', () => {
  test.each([
    'localhost',
    '127.1',
    '127.00.0.1',
    '256.0.0.1',
    '0.0.0.0',
    '::',
    '0:0:0:0:0:0:0:0',
    '[::1]',
    '::g',
  ])('rejects invalid or wildcard address %s', (host) => {
    expect(() => parseConnectionConfig({ ...initial, host })).toThrow()
  })

  test.each([NaN, 0, 65536, 1.5, '17890'])(
    'rejects invalid port %s',
    (port) => {
      expect(() => parseConnectionConfig({ ...initial, port })).toThrow()
    },
  )

  test('accepts IPv6 loopback and requires a complete TLS pair for non-local IPs', () => {
    expect(
      parseConnectionConfig({ ...initial, host: '::1', port: 1 }).host,
    ).toBe('::1')
    expect(() =>
      parseConnectionConfig({ ...initial, host: '2001:db8::1' }),
    ).toThrow('TLS')
    expect(
      parseConnectionConfig({
        ...initial,
        certificatePath: 'cert.pem',
        host: '2001:db8::1',
        keyPath: 'key.pem',
        port: 65535,
      }).port,
    ).toBe(65535)
  })
})

function store(save = vi.fn()) {
  return { load: () => initial, save }
}

describe('desktop connection lifecycle', () => {
  test('closes an in-flight replacement before finishing shutdown', async () => {
    const original = createListener(initial)
    const replacement = createListener(updated)
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const configStore = store()
    const create = vi
      .fn()
      .mockResolvedValueOnce(original)
      .mockImplementationOnce(async () => {
        await pending
        return replacement
      })
    const connection = await manageConnection({
      configStore,
      create,
      log: vi.fn(),
    })

    const restarting = connection.configure(updated)
    expect(() => connection.reconnect()).toThrow('连接服务正在切换或关闭')
    const closing = connection.close()
    expect(connection.close()).toBe(closing)
    release()
    await restarting
    await closing

    expect(original.close).toHaveBeenCalledTimes(1)
    expect(replacement.close).toHaveBeenCalledTimes(1)
    expect(configStore.save).toHaveBeenCalledWith(updated)
    expect(() => connection.reconnect()).toThrow('连接服务正在切换或关闭')
  })

  test('closes a replacement and restores the prior listener if saving fails', async () => {
    const original = createListener(initial)
    const replacement = createListener(updated)
    const restored = createListener(initial)
    const configStore = store(
      vi.fn(() => {
        throw new Error('保存失败')
      }),
    )
    const create = vi
      .fn()
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(replacement)
      .mockResolvedValueOnce(restored)
    const connection = await manageConnection({
      configStore,
      create,
      log: vi.fn(),
    })

    await expect(connection.configure(updated)).rejects.toThrow('保存失败')
    expect(original.close).toHaveBeenCalledTimes(1)
    expect(replacement.close).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenLastCalledWith(initial)
    expect(connection.info()).toEqual(restored.info())
    await connection.close()
    expect(restored.close).toHaveBeenCalledTimes(1)
  })
})
