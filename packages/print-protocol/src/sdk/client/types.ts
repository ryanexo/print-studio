import type { ServiceLimits } from '@/protocol/limits.js'
import type { Result } from '@/protocol/methods/index.js'
import type {
  JobStatus,
  PrintContent,
  PrintDocument,
  PrintSettings,
} from '@/protocol/print.js'
import type { OpenTransport, TransportClose } from '@/rpc/transport.js'

import type { ConnectionMessage } from './errors.js'
import type { Printers } from './printers.js'

/**
 * 网页提交打印任务的参数。
 *
 * @example
 * ```ts
 * const options = { template, input, copies: 2, options: { paperName: 'A4' } } as const
 * ```
 */
export type PrintOptions = (
  | {
      /** 不经模板渲染的直接打印内容。 */
      content: PrintContent
      /** 默认使用空对象。 */
      input?: Record<string, unknown>
      template?: never
    }
  | {
      content?: never
      /** 提供给模板渲染器的打印数据。 */
      input: Record<string, unknown>
      /** 要打印的模板。 */
      template: PrintDocument
    }
) & {
  /** 打印份数，省略时为 1。 */
  copies?: number
  /**
   * 可选的提交去重键，长度 1–128；省略时 SDK 为本次调用生成一个。
   * 同一信任下，重试同一逻辑提交时复用此键。自动生成的待确认键可通过 `listPendingSubmissions()` 查找。
   */
  idempotencyKey?: string
  /** 双面、页码范围、纸张及缩放等可选的执行参数。 */
  options?: PrintSettings
}

/** 任务快照查询参数；省略字段时返回当前信任的全部快照。 */
export interface ListJobsOptions {
  /** 最多返回的快照数量，按创建时间倒序。 */
  limit?: number
  /** 只返回该阶段的任务。 */
  status?: JobStatus
}

/**
 * 客户端连接状态。`connected` 已认证，可打印；`pairing-required` 已协商，等待配对；
 * `connecting` 正在打开连接或协商；`disconnected` 当前无可用会话，可能正在等待自动重连。
 */
export type ConnectionState =
  'connected' | 'connecting' | 'disconnected' | 'pairing-required'

/** 当前连接状态的只读快照。 */
export interface ConnectionSnapshot {
  /**
   * 最近一次连接终止的原因，包含类别和对端或传输给出的说明；没有可报告的原因时为 `null`。
   *
   * @example
   * ```ts
   * if (snapshot.lastClose?.message === 'Trust revoked') showPairing()
   * ```
   */
  readonly lastClose: null | TransportClose
  /** 最近记录的连接错误文案；没有时为 `null`。 */
  readonly lastError: null | string
  /** 最近一次成功心跳返回的服务端 Unix 毫秒时间戳；没有时为 `null`。 */
  readonly lastHeartbeat: null | number
  /** 最近一次握手或远端状态查询返回的服务限制；断开时为 `null`。 */
  readonly limits: null | ServiceLimits
  /** 决定界面应展示连接、配对还是打印操作的状态。 */
  readonly state: ConnectionState
  /** 创建会话时配置的连接地址。 */
  readonly url: string
}

/** 读写一个连接地址的配对凭据。 */
export interface CredentialStore {
  /** 删除本地址的凭据，例如服务端拒绝原凭据时。 */
  clear(): void
  /** 读取本地址保存的凭据；未保存时返回 `undefined`。 */
  read(): string | undefined
  /**
   * 保存服务端签发的凭据，以便新实例恢复认证。存储失败时应抛出异常。
   *
   * @param token - 私密认证凭据，请勿展示或记录到日志。
   */
  write(token: string): void
}

/** 等待服务确认的提交标识；恢复时需提供相同的打印机及原始请求。 */
export interface PendingSubmission {
  /** 首次发送的 Unix 毫秒时间戳。 */
  createdAt: number
  idempotencyKey: string
  printerName: string
}

/** 按信任隔离保存待确认的提交标识。 */
export interface PendingSubmissionStore {
  read(trustId: string): readonly PendingSubmission[]
  remove(trustId: string, idempotencyKey: string): void
  write(trustId: string, entry: PendingSubmission): void
}

/** 网页连接的本地等待与重连时间，单位均为毫秒。 */
export interface ClientTimingOptions {
  /** 建立连接和完成认证的最长时间，默认 10000。 */
  connectTimeoutMs: number
  /** 连续心跳之间的间隔，默认 15000。 */
  heartbeatIntervalMs: number
  /** 自动重连退避后的最长间隔，默认 30000；不得小于 `reconnectDelayMs`。 */
  maxReconnectDelayMs: number
  /** 等待配对确认的最长时间，默认 125000。 */
  pairingTimeoutMs: number
  /** 断线后首次自动重连的等待时间，默认 3000；连续失败时逐次翻倍，最长为 `maxReconnectDelayMs`。 */
  reconnectDelayMs: number
  /** 一般请求发出后等待响应的最长时间，默认 15000。 */
  requestTimeoutMs: number
}

/** 实例化客户端会话所需的传输与宿主服务。 */
export interface DesktopSessionOptions {
  /** 连接失败或断开后自动尝试重连，默认为 `true`；协议版本不匹配时不自动重试。 */
  autoReconnect?: boolean
  /** 可选的同步存储；省略时，凭据仅在当前实例内保存。 */
  credentials?: CredentialStore
  /** 根据本地错误键生成文案，默认使用 SDK 的英文文案。 */
  message?: (key: ConnectionMessage) => string
  /** 接收状态订阅回调或凭据存储抛出的异常，默认输出到控制台。 */
  onError?: (error: unknown) => void
  /** 接收 `jobs.watch` 订阅后的任务变更推送；事件不含内容。 */
  onJobChanged?: () => Promise<void> | void
  /** 打开会话所需的文本连接；每次重新连接时调用。 */
  openTransport: OpenTransport
  /** 持久保存待确认的提交标识；省略时仅保存在当前实例内。 */
  pendingSubmissions?: PendingSubmissionStore
  /** 本地超时、心跳和重连参数；各项必须是正整数，`maxReconnectDelayMs` 不得小于 `reconnectDelayMs`。 */
  timing?: Partial<ClientTimingOptions>
  /** 在连接快照中展示的地址；实际传输端点由 `openTransport` 决定。 */
  url: string
}

/** 配对建立的信任，以及凭据是否已写入存储。 */
export interface PairingResult {
  /** 是否已写入凭据存储。为 `false` 时配对仍已成功，当前实例仍持有内存凭据。 */
  readonly persisted: boolean
  /** 桌面服务分配的信任记录 ID，可用于管理或撤销授权。 */
  readonly trustId: string
}

/**
 * 管理一个桌面打印会话。打印、远端状态和心跳方法会按需连接，并要求会话已认证。
 * SDK 连接错误可用 `DesktopClientError` 识别，服务端拒绝可用 `DesktopClientResponseError` 的 `code` 处理。
 */
export interface DesktopClient {
  /**
   * 取消排队或渲染中的任务；已进入系统提交阶段的任务返回 `JOB_NOT_CANCELLABLE`。
   *
   * @param id - 提交时返回的任务 ID。
   * @returns 取消后的任务快照。
   * @throws 连接未获认证或请求失败时拒绝；任务不可查询时，服务端返回 `JOB_NOT_FOUND`。
   */
  cancelJob(id: string): Promise<Result<'jobs.cancel'>>
  /**
   * 建立会话，有凭据时尝试恢复认证。并发调用共享当前连接尝试。
   *
   * @returns 协议协商完成后兑现；通过 `getStatus()` 区分 `connected` 和 `pairing-required`。
   * @throws 连接、握手失败或实例已释放时，Promise 拒绝。
   */
  connect(): Promise<void>
  /** 永久释放实例，关闭连接、停止重连并清除订阅。可重复调用；不会删除已持久化的凭据。 */
  dispose(): void
  /**
   * 清除一条本地待确认标识，不改变桌面任务。存储失败交给 `onError`。
   * @param idempotencyKey - 要清除的提交键。
   * @param trustId - 已知的信任 ID；传入时不连接服务，省略时使用当前已认证信任。
   * @throws 实例已释放，或省略信任 ID 且未能认证时，Promise 拒绝。
   */
  forgetPendingSubmission(
    idempotencyKey: string,
    trustId?: string,
  ): Promise<void>
  /**
   * 查询当前认证身份可访问的任务。
   *
   * @param id - 提交时返回的任务 ID。
   * @returns 查询时的任务快照。
   * @throws 连接未获认证或请求失败时拒绝；任务不可查询时，服务端返回 `JOB_NOT_FOUND`。
   */
  getJob(id: string): Promise<Result<'jobs.get'>>
  /**
   * 从已认证的服务读取名称、版本、实际限制及服务端最近收到的心跳时间。
   *
   * @returns 服务端状态并更新本地限制；尚未收到心跳时，`lastHeartbeat` 为 `null`。
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  getRemoteStatus(): Promise<Result<'status'>>
  /** 读取本地状态副本，不发起网络请求；持续观察请使用 `subscribe()`。 */
  getStatus(): ConnectionSnapshot
  /**
   * 按条件查询当前认证身份可访问的任务快照，不包含打印内容。
   *
   * @param params - 数量与阶段过滤条件；省略时返回全部快照。
   * @returns 按创建时间倒序排列的快照数组。
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  listJobs(params?: ListJobsOptions): Promise<Result<'jobs.list'>>
  /**
   * 按创建时间倒序读取本地待确认标识。使用原打印机、原请求和原键可重试。
   * @param trustId - 已知的信任 ID；传入时不连接服务，省略时使用当前已认证信任。
   * @throws 实例已释放，或省略信任 ID 且未能认证时，Promise 拒绝。
   */
  listPendingSubmissions(trustId?: string): Promise<PendingSubmission[]>
  /**
   * 枚举桌面宿主提供的打印队列。
   *
   * @returns 关联当前连接的打印机列表，可查找默认打印机或直接提交任务。
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  listPrinters(): Promise<Printers>
  /**
   * 向桌面端申请授权。批准后，当前会话进入 `connected`，SDK 尝试保存凭据供以后重连。
   *
   * @param code - 桌面端显示的一次性配对码。
   * @param account - 供桌面端审批与管理时识别账户的标签，默认空字符串。
   * @returns 信任记录 ID 及凭据持久化结果。
   * @throws 已认证、配对码无效或过期、审批被拒或请求失败时，Promise 拒绝。
   * @example
   * ```ts
   * await client.connect()
   * if (client.getStatus().state === 'pairing-required') {
   *   const { persisted } = await client.pair(code, '前台')
   *   if (!persisted) console.warn('配对成功，凭据仅在当前实例中保存')
   * }
   * ```
   */
  pair(code: string, account?: string): Promise<PairingResult>
  /**
   * 向已认证的服务主动发送心跳，并更新本地连接快照。
   *
   * @returns 对端响应中的 Unix 毫秒时间戳。
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  ping(): Promise<number>
  /**
   * 关闭当前连接、取消待处理请求与重连等待，立即用现有凭据重新连接。
   *
   * @returns 新会话协商完成后兑现，仍可能需要配对。
   * @throws 连接、握手失败或实例已释放时，Promise 拒绝。
   */
  reconnect(): Promise<void>
  /**
   * 使用系统默认打印机提交任务；没有默认打印机时在桌面端选择。
   *
   * @param options - 模板和数据或直接内容，以及可选的执行参数。
   * @returns 宿主返回的任务快照；用其 `id` 调用 `getJob()` 查询进度。
   * @throws 参数无效、连接未获认证、选择取消或超时、请求失败时，Promise 拒绝。
   * @example
   * ```ts
   * const job = await client.submit({ template, input })
   * const current = await client.getJob(job.id)
   * ```
   */
  submit(options: PrintOptions): Promise<Result<'jobs.submit'>>
  /**
   * 立即提供当前快照，并在此后状态更新时通知监听器。
   *
   * @param listener - 接收连接快照，用于更新界面或记录诊断信息。
   * @returns 解除订阅函数，可在界面卸载时调用。
   * @throws `DesktopClientError`，当实例已释放时。
   */
  subscribe(listener: (snapshot: ConnectionSnapshot) => void): () => void
  /**
   * 停止接收当前连接的任务变更推送。
   *
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  unwatchJobs(): Promise<Result<'jobs.unwatch'>>
  /**
   * 订阅当前连接的任务变更推送；宿主队列变化后触发 `onJobChanged`，
   * 事件不含内容，详情由 `getJob()`/`listJobs()` 拉取。成功的订阅在重连后自动恢复，并立即补一次刷新通知。
   * 服务未提供订阅方法时，定期通知调用方查询。
   *
   * @throws 连接未获认证或请求失败时，Promise 拒绝。
   */
  watchJobs(): Promise<Result<'jobs.watch'>>
}
