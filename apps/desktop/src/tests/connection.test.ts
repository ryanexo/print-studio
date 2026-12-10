import { createServer } from 'node:net'
import { describe, expect, test, vi } from 'vitest'

import type { ConnectionConfig } from '../shared/contracts'

import {
  DEFAULT_CONNECTION_CONFIG,
  parseConnectionConfig,
} from '../main/core/config'
import { probeListenerBinding } from '../main/infrastructure/transport/probe'
import { manageConnection } from '../main/services/connection'
import { isHttpWebOrigin } from '../shared/connection-validation'

function createListener(config: ConnectionConfig) {
  return {
    close: vi.fn(async () => undefined),
    createPairing: vi.fn(() => {
      return { code: '135790', expiresAt: 1000 }
    }),
    info() {
      return {
        config,
        connections: 0,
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
    'https://app.example.com',
    'http://localhost:5173',
    'http://app.example.com',
  ])('accepts the HTTP(S) web origin %s', (origin) => {
    expect(isHttpWebOrigin(origin)).toBe(true)
  })

  test.each(['null', 'file:///tmp/index.html', 'https://app.example.com/path'])(
    'rejects the invalid web origin %s',
    (origin) => {
      expect(isHttpWebOrigin(origin)).toBe(false)
    },
  )

  test('applies generated files together and discards failed replacements', async () => {
    const discard = vi.fn(async () => {})
    const files = {
      certificatePath: 'server.pem',
      discard,
      keyPath: 'server-key.pem',
      rootCertificatePath: 'root.crt',
    }
    const configStore = { load: () => initial, save: vi.fn() }
    const create = vi.fn(async (config: ConnectionConfig) =>
      createListener(config),
    )
    const generateTlsFiles = vi.fn(async () => files)
    const connection = await manageConnection({
      configStore,
      create,
      generatedTls: {
        generate: generateTlsFiles,
        inspect: async () => {
          return { discard: [], inUse: false }
        },
      },
      log: vi.fn(),
    })
    try {
      const { discard: _discard, ...paths } = files
      const expected = { ...initial, ...paths }
      const first = connection.generateTlsCertificate()
      expect(() => connection.reconnect()).toThrow('正在切换')
      await expect(first).resolves.toMatchObject({ config: expected })
      expect(generateTlsFiles).toHaveBeenCalledWith(initial.host)
      expect(configStore.save).toHaveBeenCalledWith(expected)
      expect(discard).not.toHaveBeenCalled()

      generateTlsFiles.mockResolvedValueOnce({
        ...files,
        certificatePath: 'next.pem',
      })
      const unreadable = createListener(expected)
      vi.spyOn(unreadable, 'info').mockImplementation(() => {
        throw new Error('Cannot read listener snapshot')
      })
      create.mockResolvedValueOnce(unreadable)
      await expect(connection.generateTlsCertificate()).rejects.toThrow(
        'Cannot read listener snapshot',
      )
      expect(unreadable.close).toHaveBeenCalledOnce()
      expect(configStore.save).toHaveBeenCalledTimes(1)
      expect(discard).toHaveBeenCalledOnce()
      expect(connection.info().config).toEqual(expected)

      const forged = { ...expected, rootCertificatePath: 'other.crt' }
      await expect(connection.configure(forged)).resolves.toMatchObject({
        config: expected,
      })
      const manual = await connection.configure({
        ...forged,
        keyPath: 'manual.pem',
      })
      expect(manual.config).not.toHaveProperty('rootCertificatePath')
    } finally {
      await connection.close()
    }
  })

  test('does not replace generated files and only opens the current public root or folder', async () => {
    const generate = vi.fn()
    const discard = vi.fn()
    const open = vi.fn(async (_path: string) => '')
    const connection = await manageConnection({
      configStore: { load: () => initial, save: vi.fn() },
      create: async (config) => createListener(config),
      generatedTls: {
        generate,
        inspect: async () => {
          return {
            discard: [discard],
            guide: {
              certificatePath: 'generated/root.crt',
              directory: 'generated',
            },
            inUse: true,
          }
        },
      },
      log: vi.fn(),
    })
    try {
      await expect(connection.generatedTlsStatus()).resolves.toEqual({
        count: 1,
        guide: 'root-and-directory',
        inUse: true,
      })
      await expect(connection.generateTlsCertificate()).rejects.toThrow(
        '请先删除',
      )
      await expect(
        connection.configure({ ...initial, keyPath: 'manual.pem' }),
      ).rejects.toThrow('须成组管理')
      await connection.openGeneratedTlsLocation('certificate', open)
      await connection.openGeneratedTlsLocation('directory', open)
      expect(open.mock.calls).toEqual([['generated/root.crt'], ['generated']])
      open.mockResolvedValueOnce('Open failed')
      await expect(
        connection.openGeneratedTlsLocation('certificate', open),
      ).rejects.toThrow('Open failed')
      expect(generate).not.toHaveBeenCalled()
      expect(discard).not.toHaveBeenCalled()
    } finally {
      await connection.close()
    }
  })

  test('requires local listening before deleting active files, and preserves them on switching failure', async () => {
    const managed = {
      ...initial,
      certificatePath: 'server.pem',
      host: '192.0.2.48',
      keyPath: 'server-key.pem',
      rootCertificatePath: 'root.crt',
      tlsEnabled: true,
    }
    const save = vi.fn()
    const discard = vi.fn(async () => {
      expect(save).toHaveBeenLastCalledWith(initial)
    })
    const create = vi.fn(async (config: ConnectionConfig) =>
      createListener(config),
    )
    const connection = await manageConnection({
      configStore: { load: () => managed, save },
      create,
      generatedTls: {
        generate: vi.fn(),
        inspect: async () => {
          return { discard: [discard], inUse: true }
        },
      },
      log: vi.fn(),
    })
    try {
      await expect(connection.deleteGeneratedTlsCertificates()).rejects.toThrow(
        '改为本机监听',
      )
      expect(create).toHaveBeenCalledOnce()
      expect(discard).not.toHaveBeenCalled()
      await connection.configure({ ...managed, host: initial.host })
      create.mockRejectedValueOnce(new Error('Cannot restart listener'))
      await expect(connection.deleteGeneratedTlsCertificates()).rejects.toThrow(
        'Cannot restart listener',
      )
      expect(discard).not.toHaveBeenCalled()
      expect(connection.info().config).toMatchObject({ tlsEnabled: true })
      await expect(
        connection.deleteGeneratedTlsCertificates(),
      ).resolves.toEqual({
        complete: true,
        config: initial,
      })
      expect(discard).toHaveBeenCalledOnce()
    } finally {
      await connection.close()
    }
  })

  test('cleans unused files without restarting and reports partial failure for retry', async () => {
    const config = {
      ...initial,
      certificatePath: 'external.pem',
      keyPath: 'external-key.pem',
      tlsEnabled: true,
    }
    const locked = vi.fn().mockRejectedValueOnce(new Error('Locked'))
    const stale = vi.fn()
    const save = vi.fn()
    const log = vi.fn()
    const create = vi.fn(async (config: ConnectionConfig) =>
      createListener(config),
    )
    const inspect = vi
      .fn()
      .mockResolvedValueOnce({ discard: [locked, stale], inUse: false })
      .mockResolvedValueOnce({ discard: [locked], inUse: false })
    const connection = await manageConnection({
      configStore: { load: () => config, save },
      create,
      generatedTls: { generate: vi.fn(), inspect },
      log,
    })
    try {
      await expect(
        connection.deleteGeneratedTlsCertificates(),
      ).resolves.toEqual({ complete: false, config })
      expect(stale).toHaveBeenCalledOnce()
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ level: 'error' }),
      )
      await expect(
        connection.deleteGeneratedTlsCertificates(),
      ).resolves.toEqual({ complete: true, config })
      expect(create).toHaveBeenCalledOnce()
      expect(save).not.toHaveBeenCalled()
    } finally {
      await connection.close()
    }
  })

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
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          details: expect.objectContaining({
            reason: expect.stringContaining('unreachable'),
          }),
          level: 'warn',
          message: '监听测试失败',
        }),
      )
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
  test('keeps occupied configuration available and recovers on a new port', async () => {
    const occupied = Object.assign(new Error('address in use'), {
      code: 'EADDRINUSE',
    })
    const create = vi
      .fn()
      .mockRejectedValueOnce(occupied)
      .mockRejectedValueOnce(occupied)
      .mockResolvedValueOnce(createListener(updated))
    const log = vi.fn()
    const configStore = store()
    const connection = await manageConnection({ configStore, create, log })

    expect(connection.info()).toEqual({
      config: initial,
      error: 'address-in-use',
    })
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'error', message: '连接服务启动失败' }),
    )
    await expect(connection.reconnect()).rejects.toBe(occupied)
    expect(connection.info()).toEqual({
      config: initial,
      error: 'address-in-use',
    })
    await connection.configure(updated)
    expect(connection.info()).toEqual(createListener(updated).info())
    expect(configStore.save).toHaveBeenCalledWith(updated)
    await connection.close()
  })

  test('still rejects unexpected startup failures', async () => {
    await expect(
      manageConnection({
        configStore: store(),
        create: async () => {
          throw new Error('unexpected')
        },
        log: vi.fn(),
      }),
    ).rejects.toThrow('unexpected')
  })

  test('retains ownership of a listener after closing it during configuration fails', async () => {
    const original = createListener(initial)
    const failure = new Error('close failed')
    original.close.mockRejectedValueOnce(failure)
    const create = vi.fn(async () => original)
    const log = vi.fn()
    const connection = await manageConnection({
      configStore: store(),
      create,
      log,
    })

    await expect(connection.configure(updated)).rejects.toBe(failure)
    expect(connection.info()).toEqual(original.info())
    expect(create).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'error', message: '关闭原监听器失败' }),
    )
    await connection.close()
    expect(original.close).toHaveBeenCalledTimes(2)
  })

  test('does not attribute an attempted address conflict to the saved address', async () => {
    const occupied = Object.assign(new Error('address in use'), {
      code: 'EADDRINUSE',
    })
    const create = vi
      .fn()
      .mockResolvedValueOnce(createListener(initial))
      .mockRejectedValueOnce(new Error('replacement failed'))
      .mockRejectedValueOnce(new Error('rollback failed'))
      .mockRejectedValueOnce(occupied)
    const configStore = store()
    const connection = await manageConnection({
      configStore,
      create,
      log: vi.fn(),
    })

    await expect(connection.configure(updated)).rejects.toBeInstanceOf(
      AggregateError,
    )
    await expect(connection.configure(updated)).rejects.toBe(occupied)
    expect(connection.info).toThrow('连接服务未运行')
    expect(configStore.save).not.toHaveBeenCalled()
    await connection.close()
  })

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
