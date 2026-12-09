import type {
  ConnectionConfig,
  ListenerAddress,
  PairingCodeInfo,
  ServerInfo,
} from '../../shared/contracts'
import type { GeneratedTlsFiles } from '../core/config'
import type { SettingsRepository } from '../core/settings'

import {
  isListenAddress,
  isListenPort,
} from '../../shared/connection-validation'
import { parseConnectionConfig } from '../core/config'

/** 连接服务切换和对外查询所需的监听器能力。 */
interface Listener {
  close(): Promise<void>
  createPairing(): PairingCodeInfo
  info(): ServerInfo
  revoke(id: string): void
}

/** 判断监听失败是否由地址占用引起。 */
function isAddressInUse(error: unknown): boolean {
  return (
    error instanceof Error && 'code' in error && error.code === 'EADDRINUSE'
  )
}

/** 管理当前监听器，串行变更配置并在退出时等待正在执行的切换。 */
export async function manageConnection(options: {
  configStore: SettingsRepository<ConnectionConfig>
  create(config: ConnectionConfig): Promise<Listener>
  generateTlsFiles?(host: string): Promise<GeneratedTlsFiles>
  log(message: string): void
  onChange?(): void
  probe?(config: ListenerAddress): Promise<void>
  probeBinding?(address: ListenerAddress): Promise<void>
}) {
  let config = options.configStore.load()
  let server: Listener | undefined
  let addressInUse = false
  try {
    server = await options.create(config)
    options.log(`服务启动：${server.info().url}`)
  } catch (error) {
    if (!isAddressInUse(error)) {
      throw error
    }
    addressInUse = true
    options.log(`连接服务启动失败：${String(error)}`)
  }
  let transition: Promise<ServerInfo> | undefined
  let shutdown: Promise<void> | undefined

  /** 通知订阅方重新读取监听器状态。 */
  function publishChange(): void {
    try {
      options.onChange?.()
    } catch (error) {
      options.log(`连接状态通知失败：${String(error)}`)
    }
  }

  /** 获取当前可用的监听器。 */
  function requireServer(): Listener {
    if (!server || shutdown) {
      throw new Error('连接服务未运行')
    }
    return server
  }

  /** 关闭当前监听器并应用新配置，失败时尝试恢复原监听器。 */
  async function replace(
    next: ConnectionConfig,
    save: boolean,
  ): Promise<ServerInfo> {
    const previous = server
    try {
      await previous?.close()
    } catch (error) {
      options.log(`关闭原监听器失败：${String(error)}`)
      throw error
    }
    server = undefined
    publishChange()

    let replacement: Listener | undefined
    let info: ServerInfo
    try {
      replacement = await options.create(next)
      info = replacement.info()
      if (save) {
        options.configStore.save(next)
      }
    } catch (error) {
      options.log(`连接服务更新失败：${String(error)}`)
      try {
        await replacement?.close()
        if (previous && !shutdown) {
          server = await options.create(config)
          addressInUse = false
          publishChange()
        } else if (
          next.host === config.host &&
          next.port === config.port &&
          isAddressInUse(error)
        ) {
          addressInUse = true
          publishChange()
        }
      } catch (rollbackError) {
        addressInUse = isAddressInUse(rollbackError)
        publishChange()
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
    addressInUse = false
    publishChange()
    options.log(`服务监听：${info.url}`)
    return info
  }

  /** 执行唯一的监听器切换，直到完成才接受下一次变更。 */
  function runTransition(work: () => Promise<ServerInfo>): Promise<ServerInfo> {
    if (shutdown || transition) {
      throw new Error('连接服务正在切换或关闭')
    }
    const pending = work().finally(() => {
      transition = undefined
    })
    transition = pending
    return pending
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
      const next = parseConnectionConfig(value)
      delete next.rootCertificatePath
      if (
        config.rootCertificatePath &&
        next.certificatePath === config.certificatePath &&
        next.keyPath === config.keyPath
      ) {
        next.rootCertificatePath = config.rootCertificatePath
      }
      return runTransition(() => replace(next, true))
    },
    createPairing() {
      return requireServer().createPairing()
    },
    /** 将生成的证书和私钥一起应用，保留用户当前的 TLS 开关。 */
    generateTlsCertificate(): Promise<ServerInfo> {
      const generate = options.generateTlsFiles
      if (!generate) {
        throw new Error('当前运行环境不支持生成 TLS 证书')
      }
      return runTransition(async () => {
        const { certificatePath, discard, keyPath, rootCertificatePath } =
          await generate(config.host)
        try {
          return await replace(
            { ...config, certificatePath, keyPath, rootCertificatePath },
            true,
          )
        } catch (error) {
          try {
            await discard()
          } catch (cleanupError) {
            options.log(`清理未应用的 TLS 文件失败：${String(cleanupError)}`)
          }
          throw error
        }
      })
    },
    info() {
      if (!server && addressInUse && !shutdown) {
        return {
          config: structuredClone(config),
          error: 'address-in-use' as const,
        }
      }
      return requireServer().info()
    },
    reconnect() {
      return runTransition(() => replace(config, false))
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
