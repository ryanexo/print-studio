import type { Timers, TransportOpener } from '@printstack/protocol'

/** SDK 当前连接及授权状态。 */
export type PrintClientState =
  | 'authorization-required'
  | 'connecting'
  | 'disconnected'
  | 'ready'
  | 'reconnecting'

/** 网页 SDK 配置。凭据按页面来源、地址和账号保存。 */
export interface PrintClientOptions {
  account?: string
  /** 本地每连接发送缓冲字节上限，由协议运行时执行。 */
  maxSendBufferBytes?: number
  open?: TransportOpener
  /** 不提供时使用浏览器 localStorage，不可用时仅保留在实例内。 */
  storage?: null | Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
  /** 连接及重连使用的计时实现。 */
  timers?: Timers
  url?: string
}
