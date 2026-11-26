import type {
  ConnectionConfig,
  ListenerAddress,
  ServerInfo,
} from '@/shared/contracts'

import { isListenAddress, isListenPort } from '@/shared/connection-validation'

import { parseConnectionConfig } from '../core/config'

interface Listener {
  close(): Promise<void>
  createPairing(): { code: string; expiresAt: number }
  info(): ServerInfo
  /** 发布指定所有者的任务变更。 */
  publishJobsChanged(owner: string): void
  revoke(id: string): void
}

/** 管理当前监听器，串行变更配置并在退出时等待正在执行的切换。 */
export async function manageConnection(options: {
  configStore: {
    load(): ConnectionConfig
    save(config: ConnectionConfig): void
  }
  create(config: ConnectionConfig): Promise<Listener>
  log(message: string): void
  onChange?(): void
  probe?(config: ListenerAddress): Promise<void>
  probeBinding?(address: ListenerAddress): Promise<void>
}) {
  let config = options.configStore.load()
  let server: Listener | undefined = await options.create(config)
  options.log(`服务启动：${server.info().url}`)
  let transition: Promise<ServerInfo> | undefined
  let shutdown: Promise<void> | undefined

  function publishChange(): void {
    try {
      options.onChange?.()
    } catch (error) {
      options.log(`连接状态通知失败：${String(error)}`)
    }
  }

  function requireServer(): Listener {
    if (!server || shutdown) {
      throw new Error('连接服务未运行')
    }
    return server
  }

  async function replace(
    next: ConnectionConfig,
    save: boolean,
  ): Promise<ServerInfo> {
    const previous = server
    server = undefined
    publishChange()
    await previous?.close()
    let replacement: Listener | undefined
    try {
      replacement = await options.create(next)
      if (save) {
        options.configStore.save(next)
      }
    } catch (error) {
      try {
        await replacement?.close()
        if (!shutdown) {
          server = await options.create(config)
          publishChange()
        }
      } catch (rollbackError) {
        const failure = new AggregateError(
          [error, rollbackError],
          `更新连接失败，且无法恢复原配置：${String(rollbackError)}`,
        )
        options.log(failure.message)
        throw failure
      }
      throw error
    }
    config = next
    server = replacement
    publishChange()
    const info = replacement.info()
    options.log(`服务监听：${info.url}`)
    return info
  }

  function restart(next: ConnectionConfig, save: boolean): Promise<ServerInfo> {
    if (shutdown || transition) {
      throw new Error('连接服务正在切换或关闭')
    }
    transition = replace(next, save).finally(() => {
      transition = undefined
    })
    return transition
  }

  return {
    close(): Promise<void> {
      shutdown ??= (async () => {
        // 配置操作的失败由发起方处理，退出仍须关闭现存监听器。
        await Promise.allSettled(transition ? [transition] : [])
        await server?.close()
      })()
      return shutdown
    },
    configure(value: unknown) {
      return restart(parseConnectionConfig(value), true)
    },
    createPairing() {
      const pairing = requireServer().createPairing()
      publishChange()
      return pairing
    },
    info() {
      return requireServer().info()
    },
    /** 将指定所有者的任务变更交给当前监听器。 */
    publishJobsChanged(owner: string) {
      try {
        server?.publishJobsChanged(owner)
      } catch (error) {
        options.log(`任务变更推送失败：${String(error)}`)
      }
    },
    reconnect() {
      return restart(config, false)
    },
    revoke(id: string) {
      requireServer().revoke(id)
      publishChange()
    },
    /** 测试当前端点的连通性，或测试新端点是否可在本机绑定。 */
    async testListener(value?: unknown): Promise<boolean> {
      let address: ListenerAddress = config
      if (value !== undefined) {
        if (
          !value ||
          typeof value !== 'object' ||
          !('host' in value) ||
          typeof value.host !== 'string' ||
          !isListenAddress(value.host) ||
          !('port' in value) ||
          !isListenPort(value.port)
        ) {
          return false
        }
        address = { host: value.host, port: value.port }
      }
      const current = server
      const isActive =
        address.host === config.host && address.port === config.port
      const probe = isActive && current ? options.probe : options.probeBinding
      if (
        shutdown ||
        transition ||
        (!current && value === undefined) ||
        !probe
      ) {
        return false
      }
      try {
        await probe(address)
        return server === current && !transition && !shutdown
      } catch (error) {
        options.log(`监听测试失败：${String(error)}`)
        return false
      }
    },
  }
}
