import type {
  ConnectionConfig,
  DeleteGeneratedTlsResult,
  GeneratedTlsLocation,
  GeneratedTlsStatus,
  ListenerAddress,
  PairingCodeInfo,
  ServerInfo,
} from '../../shared/contracts'
import type { DiagnosticEntry } from '../../shared/diagnostics'
import type { GeneratedTlsStorage } from '../core/config'
import type { SettingsRepository } from '../core/settings'

import {
  isListenAddress,
  isListenPort,
  requiresTls,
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
  generatedTls?: GeneratedTlsStorage
  log(entry: DiagnosticEntry): void
  onChange?(): void
  probe?(config: ListenerAddress): Promise<void>
  probeBinding?(address: ListenerAddress): Promise<void>
}) {
  const { log } = options
  const logFailure = (message: string, error: unknown) =>
    log({
      details: { reason: String(error) },
      domain: 'service',
      level: 'error',
      message,
    })
  let config = options.configStore.load()
  let server: Listener | undefined
  let addressInUse = false
  try {
    server = await options.create(config)
    log({
      details: { url: server.info().url },
      domain: 'service',
      level: 'info',
      message: '服务启动',
    })
  } catch (error) {
    if (!isAddressInUse(error)) {
      throw error
    }
    addressInUse = true
    logFailure('连接服务启动失败', error)
  }
  let transition: Promise<unknown> | undefined
  let shutdown: Promise<void> | undefined

  /** 通知订阅方重新读取监听器状态。 */
  function publishChange(): void {
    try {
      options.onChange?.()
    } catch (error) {
      logFailure('连接状态通知失败', error)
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
      logFailure('关闭原监听器失败', error)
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
        log({
          details: { url: info.url },
          domain: 'service',
          level: 'info',
          message: '连接配置已保存',
        })
      }
    } catch (error) {
      logFailure('连接服务更新失败', error)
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
        logFailure(failure.message, rollbackError)
        throw failure
      }
      throw error
    }
    config = next
    server = replacement
    addressInUse = false
    publishChange()
    log({
      details: { url: info.url },
      domain: 'service',
      level: 'info',
      message: '服务监听',
    })
    return info
  }

  /** 执行唯一的监听器切换，直到完成才接受下一次变更。 */
  function runTransition<T>(work: () => Promise<T>): Promise<T> {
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
        try {
          await server?.close()
        } finally {
          log({ domain: 'service', level: 'info', message: '服务关闭' })
        }
      })()
      return shutdown
    },
    configure(value: unknown) {
      const next = parseConnectionConfig(value)
      delete next.rootCertificatePath
      return runTransition(async () => {
        const pathsChanged =
          next.certificatePath !== config.certificatePath ||
          next.keyPath !== config.keyPath
        if (pathsChanged && options.generatedTls) {
          const current = await options.generatedTls.inspect(config)
          const requested = current.inUse
            ? current
            : await options.generatedTls.inspect(next)
          if (requested.inUse) {
            throw new Error('客户端生成的 TLS 证书须成组管理')
          }
        } else if (config.rootCertificatePath && !pathsChanged) {
          next.rootCertificatePath = config.rootCertificatePath
        }
        return replace(next, true)
      })
    },
    createPairing() {
      return requireServer().createPairing()
    },
    /** 先完成连接切换再清理文件，保证切换失败时仍可使用原证书。 */
    deleteGeneratedTlsCertificates(): Promise<DeleteGeneratedTlsResult> {
      return runTransition(async () => {
        const inventory = await options.generatedTls?.inspect(config)
        if (!inventory) {
          throw new Error('当前运行环境不支持清理 TLS 证书')
        }
        if (inventory.inUse) {
          if (requiresTls(config.host)) {
            throw new Error('请先改为本机监听，再删除当前生成的 TLS 证书')
          }
          const next = {
            ...config,
            certificatePath: '',
            keyPath: '',
            tlsEnabled: false,
          }
          delete next.rootCertificatePath
          await replace(next, true)
        }
        let complete = true
        for (const discard of inventory.discard) {
          try {
            await discard()
          } catch (error) {
            complete = false
            logFailure('清理生成的 TLS 文件失败', error)
          }
        }
        publishChange()
        return { complete, config: structuredClone(config) }
      })
    },
    /** 从磁盘读取受管证书状态，不把文件操作目标暴露给渲染进程。 */
    async generatedTlsStatus(): Promise<GeneratedTlsStatus | undefined> {
      const inventory = await options.generatedTls?.inspect(config)
      if (!inventory) {
        return undefined
      }
      return {
        count: inventory.discard.length,
        ...(inventory.guide
          ? {
              guide: inventory.guide.certificatePath
                ? 'root-and-directory'
                : 'directory',
            }
          : {}),
        inUse: inventory.inUse,
      }
    },
    /** 将生成的证书和私钥一起应用，保留用户当前的 TLS 开关。 */
    generateTlsCertificate(): Promise<ServerInfo> {
      const storage = options.generatedTls
      if (!storage) {
        throw new Error('当前运行环境不支持生成 TLS 证书')
      }
      return runTransition(async () => {
        const inventory = await storage.inspect(config)
        if (inventory.discard.length > 0) {
          throw new Error('请先删除已生成的 TLS 证书')
        }
        const { certificatePath, discard, keyPath, rootCertificatePath } =
          await storage.generate(config.host)
        try {
          return await replace(
            { ...config, certificatePath, keyPath, rootCertificatePath },
            true,
          )
        } catch (error) {
          try {
            await discard()
          } catch (cleanupError) {
            logFailure('清理未应用的 TLS 文件失败', cleanupError)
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
    /** 打开与当前证书组对应的公开材料；不使用渲染进程提供的路径。 */
    openGeneratedTlsLocation(
      location: GeneratedTlsLocation,
      open: (path: string) => Promise<string>,
    ): Promise<void> {
      return runTransition(async () => {
        const inventory = await options.generatedTls?.inspect(config)
        const guide = inventory?.guide
        const path =
          location === 'certificate' ? guide?.certificatePath : guide?.directory
        if (!path) {
          throw new Error('公开根证书或所在文件夹不可用')
        }
        const error = await open(path)
        if (error) {
          throw new Error(error)
        }
      })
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
        log({
          details: { host: address.host, port: address.port },
          domain: 'service',
          level: 'info',
          message: '监听测试成功',
        })
        return server === current && !transition && !shutdown
      } catch (error) {
        log({
          details: {
            host: address.host,
            port: address.port,
            reason: String(error),
          },
          domain: 'service',
          level: 'warn',
          message: '监听测试失败',
        })
        return false
      }
    },
  }
}
