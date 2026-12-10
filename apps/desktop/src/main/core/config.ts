import { DEFAULT_HOST, DEFAULT_PORT } from '@printstack/bridge'

import type { ConnectionConfig } from '../../shared/contracts'

import {
  isListenAddress,
  isListenPort,
  requiresTls,
} from '../../shared/connection-validation'

/** TLS 生成结果；应用失败时可清理本次生成的文件。 */
export interface GeneratedTlsFiles {
  certificatePath: string
  discard(): Promise<void>
  keyPath: string
  rootCertificatePath: string
}

/** 受管文件检查结果；清理回调仅操作本次检查识别的证书组。 */
export interface GeneratedTlsInventory {
  discard: (() => Promise<void>)[]
  guide?: { certificatePath?: string; directory: string }
  inUse: boolean
}

/** 客户端生成的证书组由连接服务串行读写。 */
export interface GeneratedTlsStorage {
  generate(host: string): Promise<GeneratedTlsFiles>
  inspect(config: ConnectionConfig): Promise<GeneratedTlsInventory>
}

/** 默认仅在本机固定端口接受网页连接。 */
export const DEFAULT_CONNECTION_CONFIG: ConnectionConfig = {
  certificatePath: '',
  host: DEFAULT_HOST,
  keyPath: '',
  pairingMode: 'approval',
  port: DEFAULT_PORT,
  tlsEnabled: false,
}

/** 校验监听地址、TLS 文件路径和配对方式。 */
export function parseConnectionConfig(value: unknown): ConnectionConfig {
  if (typeof value !== 'object' || value === null) {
    throw new Error('无效的连接配置')
  }
  const config = value as Record<string, unknown>
  if (
    typeof config.host !== 'string' ||
    !isListenAddress(config.host) ||
    !isListenPort(config.port) ||
    typeof config.certificatePath !== 'string' ||
    typeof config.keyPath !== 'string' ||
    (config.rootCertificatePath !== undefined &&
      typeof config.rootCertificatePath !== 'string') ||
    (config.tlsEnabled !== undefined &&
      typeof config.tlsEnabled !== 'boolean') ||
    (config.pairingMode !== undefined &&
      config.pairingMode !== 'approval' &&
      config.pairingMode !== 'code')
  ) {
    throw new Error('请填写有效的监听地址、端口、TLS 配置和配对方式')
  }
  const hasCertificate = config.certificatePath.trim().length > 0
  const hasKey = config.keyPath.trim().length > 0
  const tlsEnabled = config.tlsEnabled ?? (hasCertificate && hasKey)
  if (
    (tlsEnabled && (!hasCertificate || !hasKey)) ||
    (!tlsEnabled && requiresTls(config.host))
  ) {
    throw new Error('启用 TLS 必须配置证书和私钥，非本机监听不得关闭 TLS')
  }
  return {
    certificatePath: config.certificatePath.trim(),
    host: config.host,
    keyPath: config.keyPath.trim(),
    pairingMode: config.pairingMode ?? 'approval',
    port: config.port,
    ...(hasCertificate && hasKey && config.rootCertificatePath?.trim()
      ? { rootCertificatePath: config.rootCertificatePath.trim() }
      : {}),
    tlsEnabled,
  }
}
