import type { ServiceLimits } from '@/protocol/limits.js'
import type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from '@/protocol/print.js'
import type { TextTransport } from '@/rpc/transport.js'

/** 桌面宿主持久保存的网页授权记录，可用于管理界面；不包含认证凭据。 */
export interface TrustRecord {
  /** 配对时提供的账户标签，用于展示。 */
  account: string
  /** 授权创建时间，Unix 毫秒时间戳。 */
  createdAt: number
  /** 信任记录 ID，用于关联任务或撤销授权。 */
  id: string
  /** 获得授权的网页来源，认证时须与连接来源匹配。 */
  origin: string
}

/** 配对、认证、撤销及信任记录读取的同步存储接口。 */
export interface TrustStore {
  /**
   * 为已批准的配对创建信任记录，并签发与来源绑定的私密凭据。
   *
   * @param origin - 连接适配器已校验的网页来源。
   * @param account - 配对申请提供的账户标签。
   * @returns 可供管理的记录，以及仅应交付给获授权对端的凭据。
   */
  add(origin: string, account: string): { record: TrustRecord; token: string }
  /**
   * 根据来源和凭据恢复授权。实现应同时检查两者。
   *
   * @param origin - 当前连接的网页来源。
   * @param token - 网页端提交的私密凭据。
   * @returns 匹配的信任记录；不存在、已撤销或来源不符时返回 `undefined`。
   */
  authenticate(origin: string, token: string): TrustRecord | undefined
  /** 枚举可在宿主管理界面显示的信任记录。 */
  list(): TrustRecord[]
  /**
   * 删除一项授权，使旧凭据无法再次通过认证。
   *
   * @param id - 要撤销的信任记录 ID。
   */
  remove(id: string): void
}

/** 一次性配对码和过期时间。 */
export interface PairingCode {
  /** 在桌面端展示并由网页端提交的验证码。 */
  code: string
  /** 验证码到期的 Unix 毫秒时间戳。 */
  expiresAt: number
}

/** 供桌面管理界面使用的快照，含活动配对码，但不含认证凭据。 */
export interface ServiceSnapshot {
  /** 当前已认证的连接数，不包括正在握手或配对的连接。 */
  connections: number
  /** 服务端最近处理心跳的 Unix 毫秒时间戳；尚未收到时为 `null`。 */
  lastHeartbeat: null | number
  /** 当前实际生效的连接限制及宿主提供的打印限制。 */
  limits: ServiceLimits
  /** 当前有效的配对码；尚未生成、已消费或已过期时为 `null`。 */
  pairing: null | PairingCode
  /** 宿主存储中尚未撤销的授权记录。 */
  trusts: TrustRecord[]
}

/** 由桌面宿主实现的打印能力，支持同步和异步结果。任务访问隔离由宿主负责。 */
export interface PrintOperations {
  /**
   * 取消当前信任可访问的排队或渲染中任务。
   *
   * @param trustId - 已认证会话的信任记录 ID。
   * @param id - 客户端提交的任务 ID。
   * @returns 取消后的任务快照；不存在或不可访问时返回 `null`。
   * @throws 任务已进入系统提交阶段或已结束时，宿主应抛出协议错误 `JOB_NOT_CANCELLABLE`。
   */
  cancelJob?: (
    trustId: string,
    id: string,
  ) => null | PrintJob | Promise<null | PrintJob>
  /**
   * 从当前信任可访问的任务中查询快照。
   *
   * @param trustId - 已认证会话的信任记录 ID。
   * @param id - 客户端提交的任务 ID。
   * @returns 找到的任务；不存在或不可访问时返回 `null`，SDK 映射为 `JOB_NOT_FOUND`。
   */
  getJob: (
    trustId: string,
    id: string,
  ) => null | PrintJob | Promise<null | PrintJob>
  /**
   * 从当前信任可访问的任务中按条件查询快照；省略时宿主可返回空数组以外的全部快照。
   *
   * @param trustId - 已认证会话的信任记录 ID。
   * @param params - 数量与阶段过滤条件。
   * @returns 按创建时间倒序排列的任务快照，不包含打印内容。
   */
  listJobs?: (
    trustId: string,
    params: { limit?: number; status?: JobStatus },
  ) => PrintJob[] | Promise<PrintJob[]>
  /**
   * 枚举宿主可用的打印队列。
   *
   * @returns 队列信息列表；没有可用打印机时返回空数组。
   */
  listPrinters: () => PrinterInfo[] | Promise<PrinterInfo[]>
  /**
   * 在宿主界面选择本次打印的目标；取消时返回 `null`，信号中止时关闭选择界面。
   *
   * @param trust - 发起选择的网页授权信息。
   * @param signal - 会话断开或选择超时后中止。
   * @returns 选中的打印机，或用户取消时返回 `null`。
   */
  selectPrinter?: (
    trust: TrustRecord,
    signal: AbortSignal,
  ) => null | PrinterInfo | Promise<null | PrinterInfo>
  /**
   * 接收已通过协议校验的请求，并按宿主规则提交任务。
   *
   * @param trustId - 已认证会话的信任记录 ID。
   * @param request - 打印模板、数据、目标队列、份数、可选的网页去重键和服务端提交标识。
   * @returns 宿主记录的任务快照，供客户端查询后续进度。
   */
  submitJob: (
    trustId: string,
    request: PrintRequest,
  ) => PrintJob | Promise<PrintJob>
}

/** 桌面服务与宿主交互所需的能力。 */
export interface DesktopServiceOptions extends PrintOperations {
  /** 根据来源及账户标签审批配对；兑现为 `true` 允许，`false` 拒绝；信号中止时关闭审批界面。 */
  approve: (
    request: { account: string; origin: string },
    signal: AbortSignal,
  ) => Promise<boolean>
  /** 每次创建配对码时调用，应返回六位数字字符串。 */
  generatePairingCode: () => string
  /** 每次预留提交令牌时调用；须由密码学安全随机源生成 1–128 字符的新令牌。 */
  generateSubmissionToken: () => string
  /** 服务执行的连接限制；宿主队列的限制由 `printLimits` 提供。 */
  limits?: Partial<Omit<ServiceLimits, 'print'>>
  /** 接收连接、认证、配对和撤销等管理日志。 */
  log?: (message: string) => void
  /** 接收处理请求或执行宿主回调遇到的内部异常，默认输出到控制台。 */
  onError?: (error: unknown) => void
  /** 读取宿主队列实际使用的打印限制，供网页查询。 */
  printLimits?: () => ServiceLimits['print']
  /** 通过握手与远端状态返回的服务名称和版本。 */
  service: { name: string; version: string }
  /** 保存授权记录及认证凭据的宿主存储。 */
  trust: TrustStore
}

/** 运行于文本传输上的桌面打印协议服务。 */
export interface DesktopService {
  /**
   * 将一条已建立的连接交给 SDK 管理。适配器必须在调用前校验并确认来源；已关闭的服务会直接关闭连接。
   *
   * @param origin - 适配器已验证的对端来源，用于审批与认证。
   * @param transport - 尚未订阅的双向文本连接。
   * @throws 传输订阅失败时，关闭该连接并传播异常。
   */
  accept(origin: string, transport: TextTransport): void
  /** 永久关闭服务，失效配对码并结束全部会话；保留宿主存储中的授权。 */
  close(): void
  /**
   * 创建新的单次配对码并替换旧码。有效配对申请仍须经宿主审批。
   *
   * @returns 供桌面端展示的验证码与失效时间。
   * @throws 服务已关闭，或宿主未提供有效的配对码时抛出错误。
   */
  createPairing(): PairingCode
  /** 读取当前已认证连接数、心跳、活动配对码和授权记录。 */
  info(): ServiceSnapshot
  /**
   * 通知指定信任的任务发生变化。已调用 `jobs.watch` 的同一信任连接会按连接节流合并，
   * 收到一条不含内容的 `jobs.changed` 事件；详情由网页按需拉取。
   * @param trustId - 任务所属的信任记录 ID。
   */
  publishJobsChanged(trustId: string): void
  /**
   * 从宿主存储撤销授权，并关闭使用该授权的现有会话。
   *
   * @param id - 要撤销的信任记录 ID，可通过 `info().trusts` 获取。
   * @throws 宿主信任存储抛出的异常会传播给调用方。
   */
  revoke(id: string): void
}
