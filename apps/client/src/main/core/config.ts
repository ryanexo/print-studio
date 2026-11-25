import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  parseOrigin,
} from '@printstack/print-protocol/server'
import { isIP } from 'node:net'

import type { ConnectionConfig } from '@/shared/contracts'

/** 默认仅在本机固定端口接受网页连接。 */
export const DEFAULT_CONNECTION_CONFIG: ConnectionConfig = {
  allowedOrigins: [],
  certificatePath: '',
  host: DEFAULT_HOST,
  keyPath: '',
  port: DEFAULT_PORT,
}

/** 允许省略 TLS 的回环地址，与协议服务的判定保持一致。 */
const loopbackHosts = new Set(['::1', DEFAULT_HOST])

/** 判断地址是否为任意地址；两者都需要 TLS 保护。 */
function isAnyAddress(host: string): boolean {
  return /^[:0]+$/.test(host) || host === '0.0.0.0'
}

/** 校验监听地址、证书及来源限制。 */
export function parseConnectionConfig(value: unknown): ConnectionConfig {
  if (typeof value !== 'object' || value === null) {
    throw new Error('无效的连接配置')
  }
  const config = value as Record<string, unknown>
  if (
    typeof config.host !== 'string' ||
    isIP(config.host) === 0 ||
    isAnyAddress(config.host) ||
    typeof config.port !== 'number' ||
    !Number.isInteger(config.port) ||
    config.port < 1 ||
    config.port > 65535 ||
    typeof config.certificatePath !== 'string' ||
    typeof config.keyPath !== 'string' ||
    !Array.isArray(config.allowedOrigins) ||
    !config.allowedOrigins.every((origin) => typeof origin === 'string')
  ) {
    throw new Error('请填写有效的 IPv4 或 IPv6 地址、端口和网页来源')
  }
  const hasCertificate = config.certificatePath.trim().length > 0
  const hasKey = config.keyPath.trim().length > 0
  if (
    hasCertificate !== hasKey ||
    (!loopbackHosts.has(config.host) && !hasCertificate)
  ) {
    throw new Error('非本机监听必须配置 TLS 证书和私钥')
  }
  const allowedOrigins = [...new Set(config.allowedOrigins.map(parseOrigin))]
  return {
    allowedOrigins,
    certificatePath: config.certificatePath.trim(),
    host: config.host,
    keyPath: config.keyPath.trim(),
    port: config.port,
  }
}
