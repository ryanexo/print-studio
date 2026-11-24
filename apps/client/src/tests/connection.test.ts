import { describe, expect, test, vi } from 'vitest'

import type { ConnectionConfig } from '../shared/contracts'

import { DEFAULT_CONNECTION_CONFIG } from '../main/core/config'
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
