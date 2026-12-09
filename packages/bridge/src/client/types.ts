import type { Timers, TransportOpener } from '@printstack/protocol'

/** SDK 当前连接及授权状态。 */
export type PrintClientState =
  | 'authorization-required'
  | 'connecting'
  | 'disconnected'
  | 'ready'
  | 'reconnecting'

/** `on` 支持的本地事件及其负载。 */
export interface PrintClientEvents {
  'state.changed': PrintClientState
}

/** 一次性连接测试的取消信号与总超时。 */
export interface PrintClientTestOptions {
  signal?: AbortSignal
  /** 打开传输与完成握手的总超时，默认 10000 毫秒。 */
  timeoutMs?: number
}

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
