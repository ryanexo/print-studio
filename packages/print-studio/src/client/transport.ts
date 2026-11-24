import type { DesktopClientOptions } from '@printstack/print-protocol/web'

import { createDesktopClient as createWebClient } from '@printstack/print-protocol/web'

import { trans } from '@/locales/runtime'

export type {
  ConnectionSnapshot,
  ConnectionState,
  DesktopClientOptions,
} from '@printstack/print-protocol/web'
export {
  DesktopClientError,
  DesktopClientResponseError,
} from '@printstack/print-protocol/web'

/** 创建带有 Print Studio 本地化消息的协议连接。 */
export function createDesktopClient(options: DesktopClientOptions = {}) {
  return createWebClient(options, (key) => trans(`client.error.${key}`))
}
