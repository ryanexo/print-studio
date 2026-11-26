import type { ConnectionConfig } from '@/shared/contracts'

import {
  isListenAddress,
  isListenPort,
  requiresTls,
} from '@/shared/connection-validation'

/** 保留用户输入原文，直到整份配置通过校验。 */
export type ConnectionDraft = Record<keyof ConnectionConfig, string>

/** 表单校验结果：可提交的配置或按字段定位的提示。 */
type DraftValidation =
  | { config: ConnectionConfig; errors?: never }
  | { config?: never; errors: Partial<ConnectionDraft> }

/** 根据已保存配置初始化可编辑草稿。 */
export function createConnectionDraft(
  config: ConnectionConfig,
): ConnectionDraft {
  return {
    ...config,
    allowedOrigins: config.allowedOrigins.join('\n'),
    port: String(config.port),
  }
}

/** 校验来源格式；最终来源限制由主进程的协议解析器执行。 */
function isAllowedOrigin(origin: string): boolean {
  try {
    const url = new URL(origin)
    const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    return (
      url.origin === origin &&
      (url.protocol === 'https:' || (local && url.protocol === 'http:'))
    )
  } catch {
    return false
  }
}

/** 校验设置草稿，在所有字段有效后转换为 IPC 配置。 */
export function validateConnectionDraft(
  draft: ConnectionDraft,
): DraftValidation {
  const host = draft.host.trim()
  const certificatePath = draft.certificatePath.trim()
  const keyPath = draft.keyPath.trim()
  const allowedOrigins = draft.allowedOrigins
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const portText = draft.port.trim()
  const port = Number(portText)
  const errors: Partial<ConnectionDraft> = {}
  if (!isListenAddress(host)) {
    errors.host = 'invalidAddress'
  }
  if (!/^[0-9]+$/.test(portText) || !isListenPort(port)) {
    errors.port = 'invalidPort'
  }
  const tlsRequired = !errors.host && requiresTls(host)
  if (!certificatePath && (tlsRequired || keyPath)) {
    errors.certificatePath = 'certificateRequired'
  }
  if (!keyPath && (tlsRequired || certificatePath)) {
    errors.keyPath = 'keyRequired'
  }
  if (!allowedOrigins.every(isAllowedOrigin)) {
    errors.allowedOrigins = 'invalidOrigin'
  }
  if (Object.keys(errors).length > 0) {
    return { errors }
  }
  return { config: { allowedOrigins, certificatePath, host, keyPath, port } }
}
