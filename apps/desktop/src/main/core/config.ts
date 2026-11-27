import { DEFAULT_HOST, DEFAULT_PORT } from '@printstack/print-client/contracts'

import type { ConnectionConfig } from '@/shared/contracts'

import {
  isListenAddress,
  isListenPort,
  parseOrigin,
  requiresTls,
} from '@/shared/connection-validation'

/** 默认仅在本机固定端口接受网页连接。 */
export const DEFAULT_CONNECTION_CONFIG: ConnectionConfig = {
  allowedOrigins: [],
  certificatePath: '',
  host: DEFAULT_HOST,
  keyPath: '',
  pairingMode: 'approval',
  port: DEFAULT_PORT,
  tlsEnabled: false,
}

/** 校验监听地址、证书及来源限制。 */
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
    (config.tlsEnabled !== undefined &&
      typeof config.tlsEnabled !== 'boolean') ||
    (config.pairingMode !== undefined &&
      config.pairingMode !== 'approval' &&
      config.pairingMode !== 'code') ||
    !Array.isArray(config.allowedOrigins) ||
    !config.allowedOrigins.every((origin) => typeof origin === 'string')
  ) {
    throw new Error('请填写有效的 IPv4 或 IPv6 地址、端口和网页来源')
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
  const allowedOrigins = [...new Set(config.allowedOrigins.map(parseOrigin))]
  return {
    allowedOrigins,
    certificatePath: config.certificatePath.trim(),
    host: config.host,
    keyPath: config.keyPath.trim(),
    pairingMode: config.pairingMode ?? 'approval',
    port: config.port,
    tlsEnabled,
  }
}
