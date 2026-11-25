import type {
  DesktopClient,
  DesktopClientOptions,
} from '@printstack/print-protocol/web'

import { createDesktopClient as createWebClient } from '@printstack/print-protocol/web'

import { trans } from '@/locales/runtime'

export type {
  ClientTimingOptions,
  ConnectionSnapshot,
  ConnectionState,
  DesktopClient,
  DesktopClientOptions,
  ListJobsOptions,
  PairingResult,
  PaperName,
  PendingSubmission,
  PrintContent,
  Printer,
  Printers,
  PrintOptions,
  PrintSettings,
  TransportClose,
} from '@printstack/print-protocol/web'
export {
  DesktopClientError,
  DesktopClientResponseError,
} from '@printstack/print-protocol/web'

/**
 * 创建使用 Print Studio 当前语言生成本地错误提示的桌面打印客户端。
 *
 * @param options - WebSocket 地址、凭据存储、重连和诊断选项。
 * @returns 尚未连接的客户端。调用 `connect()` 后，可通过 `getStatus()` 判断是否需要配对。
 * @example
 * ```ts
 * const client = createDesktopClient()
 * await client.connect()
 * console.log(client.getStatus().state)
 * ```
 */
export function createDesktopClient(
  options: DesktopClientOptions = {},
): DesktopClient {
  return createWebClient(options, (key) => trans(`client.error.${key}`))
}
