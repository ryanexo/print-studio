import type { BrowserPendingStorage } from './adapters/browser/credentials.js'
import type { ConnectionMessage } from './sdk/client/errors.js'
import type { ClientTimingOptions, DesktopClient } from './sdk/client/types.js'

import {
  createBrowserCredentials,
  createBrowserPendingSubmissions,
} from './adapters/browser/credentials.js'
import { openBrowserWebSocket } from './adapters/browser/websocket.js'
import { DEFAULT_URL } from './adapters/websocket-defaults.js'
import { createDesktopSession } from './sdk/client/session.js'

export { DEFAULT_URL } from './adapters/websocket-defaults.js'
export type {
  PaperName,
  PrintContent,
  PrintPageRange,
  PrintScaling,
  PrintSettings,
} from './protocol/print.js'
export type {
  OpenTransport,
  TextTransport,
  TransportClose,
  TransportListener,
} from './rpc/transport.js'
export type { ConnectionMessage } from './sdk/client/errors.js'
export {
  DesktopClientError,
  DesktopClientResponseError,
} from './sdk/client/errors.js'
export type { Printer, Printers } from './sdk/client/printers.js'
export { createDesktopSession } from './sdk/client/session.js'
export type {
  ClientTimingOptions,
  ConnectionSnapshot,
  ConnectionState,
  CredentialStore,
  DesktopClient,
  DesktopSessionOptions,
  ListJobsOptions,
  PairingResult,
  PendingSubmission,
  PendingSubmissionStore,
  PrintOptions,
} from './sdk/client/types.js'

/** 浏览器连接、凭据存储与诊断选项。 */
export interface DesktopClientOptions {
  /** 断线后自动重连，默认为 `true`；协议版本不匹配时不自动重试。 */
  autoReconnect?: boolean
  /** 接收订阅或凭据存储失败，默认为控制台输出。 */
  onError?: (error: unknown) => void
  /** 接收 `jobs.watch` 订阅后的任务变更推送；事件不含内容。 */
  onJobChanged?: () => Promise<void> | void
  /** 保存配对凭据和待确认的提交标识，默认使用当前来源的 `localStorage`；自定义存储须支持 `key()` 和 `length`。 */
  storage?: BrowserPendingStorage
  /** 本地请求超时、连接超时、心跳和重连间隔。 */
  timing?: Partial<ClientTimingOptions>
  /** 桌面服务的完整 WebSocket 地址，默认使用 {@link DEFAULT_URL}。 */
  url?: string
}

/**
 * 创建使用浏览器 WebSocket 的桌面打印连接，按连接地址保存配对凭据。
 *
 * @param options - 连接地址、凭据存储、重连和诊断选项。
 * @param message - 可选的本地错误翻译函数，省略时使用 SDK 的英文文案。
 * @returns 尚未连接的客户端；通过 `connect()` 协商，再根据状态决定是否需要 `pair()`。
 *
 * @example
 * ```ts
 * const client = createDesktopClient()
 * await client.connect()
 * console.log(client.getStatus())
 * client.dispose()
 * ```
 */
export function createDesktopClient(
  options: DesktopClientOptions = {},
  message?: (key: ConnectionMessage) => string,
): DesktopClient {
  const url = options.url ?? DEFAULT_URL
  return createDesktopSession({
    autoReconnect: options.autoReconnect,
    credentials: createBrowserCredentials(url, options.storage),
    message,
    onError: options.onError,
    onJobChanged: options.onJobChanged,
    openTransport: (signal) => openBrowserWebSocket(url, signal),
    pendingSubmissions: createBrowserPendingSubmissions(
      url,
      options.storage,
      options.onError,
    ),
    timing: options.timing,
    url,
  })
}
