import {
  cancelJob,
  getJob,
  listJobs,
  reserveJob,
  submitJob,
  unwatchJobs,
  watchJobs,
} from './jobs.js'
import { listPrinters, selectPrinter } from './printers.js'
import { authenticate, hello, pair, ping, status } from './session.js'

/**
 * 以线上方法名索引的只读目录。在校验信封后，用对应契约解码参数或成功结果。
 *
 * @example
 * ```ts
 * const request = parseRequest(payload)
 * if (request.method === 'ping') methods.ping.params(request.params)
 * ```
 */
export const methods = Object.freeze({
  /** 在协商完成后用已保存的凭据恢复信任，成功时返回 `trustId`。 */
  [authenticate.name]: authenticate,
  /** 在已认证的会话中取消排队或渲染中的任务。 */
  [cancelJob.name]: cancelJob,
  /** 在已认证的会话中按任务 ID 查询快照。 */
  [getJob.name]: getJob,
  /** 协商协议版本并读取服务名称和版本。 */
  [hello.name]: hello,
  /** 在已认证的会话中按信任隔离查询任务快照。 */
  [listJobs.name]: listJobs,
  /** 枚举已认证客户端可以提交任务的系统队列。 */
  [listPrinters.name]: listPrinters,
  /** 使用一次性配对码申请信任，获批后返回 `trustId` 和认证凭据。 */
  [pair.name]: pair,
  /** 更新服务端心跳记录并返回服务端当前时间。 */
  [ping.name]: ping,
  /** 为本次任务签发与信任记录绑定的提交令牌。 */
  [reserveJob.name]: reserveJob,
  /** 在桌面端选择本次打印使用的打印机。 */
  [selectPrinter.name]: selectPrinter,
  /** 读取服务身份及服务端最近处理心跳的时间。 */
  [status.name]: status,
  /** 在已认证的会话中提交任务并返回任务快照。 */
  [submitJob.name]: submitJob,
  /** 停止接收当前连接的任务变更推送。 */
  [unwatchJobs.name]: unwatchJobs,
  /** 订阅当前连接的任务变更推送；详情由 `jobs.get`/`jobs.list` 拉取。 */
  [watchJobs.name]: watchJobs,
})

/** {@link methods} 中注册的线上方法名，用于约束接收方法名的 API。 */
export type Method = keyof typeof methods
/**
 * 指定方法解码后的请求参数，例如 `Params<'jobs.get'>`。
 *
 * @typeParam M - {@link methods} 中的方法名。
 */
export type Params<M extends Method> = ReturnType<(typeof methods)[M]['params']>
/**
 * 指定方法解码后的成功结果，例如 `Result<'printers.list'>`。类型不包含响应信封或失败分支。
 *
 * @typeParam M - {@link methods} 中的方法名。
 */
export type Result<M extends Method> = ReturnType<(typeof methods)[M]['result']>
