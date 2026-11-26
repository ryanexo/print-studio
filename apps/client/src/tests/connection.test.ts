import { createServer } from 'node:net'
import { describe, expect, test, vi } from 'vitest'

import type { ConnectionConfig } from '../shared/contracts'

import {
  DEFAULT_CONNECTION_CONFIG,
  parseConnectionConfig,
} from '../main/core/config'
import { probeListenerBinding } from '../main/infrastructure/transport/probe'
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
    publishJobsChanged: vi.fn(),
    revoke: vi.fn(),
  }
}

const initial = DEFAULT_CONNECTION_CONFIG
const updated = { ...initial, port: initial.port + 1 }

describe('desktop connection configuration', () => {
  test('probes only the active configuration and reports a failed probe', async () => {
    const probe = vi
      .fn<(_config: ConnectionConfig) => Promise<void>>()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('unreachable'))
    const log = vi.fn()
    const connection = await manageConnection({
      configStore: { load: () => initial, save: vi.fn() },
      create: async (config) => createListener(config),
      log,
      probe,
    })
    try {
      expect(await connection.testListener()).toBe(true)
      await connection.configure(updated)
      expect(await connection.testListener()).toBe(false)
      expect(probe.mock.calls).toEqual([[initial], [updated]])
      expect(log).toHaveBeenCalledWith(expect.stringContaining('unreachable'))
    } finally {
      await connection.close()
    }
    expect(await connection.testListener()).toBe(false)
  })

  test('validates draft endpoints and probes their binding without replacing the listener', async () => {
    const probe = vi.fn(async () => undefined)
    const probeBinding = vi.fn(async () => undefined)
    const create = vi.fn(async (config: ConnectionConfig) =>
      createListener(config),
    )
    const save = vi.fn()
    const connection = await manageConnection({
      configStore: { load: () => initial, save },
      create,
      log: vi.fn(),
      probe,
      probeBinding,
    })
    try {
      expect(
        await connection.testListener({ host: 'localhost', port: 123 }),
      ).toBe(false)
      expect(
        await connection.testListener({ host: initial.host, port: 65536 }),
      ).toBe(false)
      expect(
        await connection.testListener({
          host: initial.host,
          port: initial.port,
        }),
      ).toBe(true)
      const changed = { host: '127.0.0.2', port: updated.port }
      expect(await connection.testListener(changed)).toBe(true)
      expect(probe).toHaveBeenCalledTimes(1)
      expect(probeBinding.mock.calls).toEqual([[changed]])
      expect(connection.info().config).toEqual(initial)
      expect(create).toHaveBeenCalledTimes(1)
      expect(save).not.toHaveBeenCalled()
    } finally {
      await connection.close()
    }
  })

  test('detects occupied ports and releases a successful temporary binding', async () => {
    const server = createServer()
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Expected a TCP address')
    }
    const endpoint = { host: '127.0.0.1', port: address.port }
    try {
      await expect(probeListenerBinding(endpoint)).rejects.toMatchObject({
        code: 'EADDRINUSE',
      })
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
    }
    await expect(probeListenerBinding(endpoint)).resolves.toBeUndefined()
    await expect(probeListenerBinding(endpoint)).resolves.toBeUndefined()
  })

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
        tlsEnabled: true,
      }).port,
    ).toBe(65535)
  })

  test('retains configured paths with TLS off and requires both paths when enabled', () => {
    const config = { ...initial, certificatePath: 'cert.pem' }
    expect(parseConnectionConfig(config)).toEqual(config)
    expect(() =>
      parseConnectionConfig({ ...config, tlsEnabled: true }),
    ).toThrow('TLS')
    expect(() =>
      parseConnectionConfig({
        ...config,
        host: '2001:db8::1',
        keyPath: 'key.pem',
      }),
    ).toThrow('TLS')
    const { tlsEnabled, ...legacy } = { ...config, keyPath: 'key.pem' }
    expect(parseConnectionConfig(legacy).tlsEnabled).toBe(true)
    expect(parseConnectionConfig({ ...legacy, tlsEnabled }).tlsEnabled).toBe(
      false,
    )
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
