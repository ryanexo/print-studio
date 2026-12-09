import type { Timers, TransportOpener } from '@printstack/protocol'

/** SDK 当前连接及授权状态。 */
export type PrintClientState =
  | 'authorization-required'
  | 'connecting'
  | 'disconnected'
  | 'ready'
  | 'reconnecting'

/** 已就绪会话协商到的业务能力；未就绪时各项均为 false。 */
export interface PrintClientCapabilities {
  /** 可提交打印任务。 */
  readonly print: boolean
  /** 可在上传前查询升级。 */
  readonly updateCheck: boolean
  /** 可提议、上传、完成或取消一次升级传输。 */
  readonly updateUpload: boolean
}

/** `on` 支持的本地事件及其负载。 */
export interface PrintClientEvents {
  'state.changed': PrintClientState
}

/** 公开查询或连接探测的取消信号与阶段超时。 */
export interface PrintClientTestOptions {
  signal?: AbortSignal
  /** 建连（含握手）和查询请求各自的时限，默认 10000 毫秒。 */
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
