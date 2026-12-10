import type { ExtensionContract } from '../protocol/contract'
import type { TransportCloseReason } from '../transport/types'

/** 经宿主认证的主体。 */
export interface Principal {
  /** 会话内唯一的主体标识。 */
  id: string
  /** 可选的展示名。 */
  name?: string
}

/** 会话的只读快照；连接存续期间可重复获取。 */
export interface SessionInfo {
  /** 服务端生成的会话标识。 */
  id: string
  /** 接入来源；由适配器在接入校验时提取，非浏览器接入可能缺失。 */
  origin?: string
  /** 已认证主体；未认证时缺失。 */
  principal?: Principal
}

/**
 * 服务端处理单个请求的结果，不含请求参数、响应内容或对端指定的请求 ID。
 *
 * @example
 * ```ts
 * const onRequestCompleted = ({ method, durationMs }: RequestObservation) => {
 *   if (method === 'handshake') console.log(durationMs)
 * }
 * ```
 */
export interface RequestObservation {
  /** 处理失败时的协议错误码；缺失表示响应已交付传输，不保证对端收到。 */
  code?: string
  /** 处理耗时，单位为毫秒。 */
  durationMs: number
  /** 握手成功时的协商扩展及其版本。 */
  extensions?: Readonly<Record<string, number>>
  /** 请求方法名；可能来自不可信对端，记录前应限定方法范围。 */
  method: string
  /** 服务端分配的会话内请求序号。 */
  sequence: number
  /** 请求处理结束时的会话快照。 */
  session: Readonly<SessionInfo>
}

/** 宿主可操作的会话句柄，不暴露内部配额或分派机制。 */
export interface ConnectionHandle {
  /** 关闭连接并中止未完成请求。 */
  close(reason?: TransportCloseReason): void
  /** 向会话发送已协商且通过授权的事件。 */
  emit(event: string, params: unknown): void
  /** 获取会话信息的只读快照。 */
  readonly session: Readonly<SessionInfo>
}

/** 宿主处理器的执行上下文。 */
export interface HandlerContext {
  /**
   * 向当前会话发布已协商、已授权的扩展事件。
   *
   * @param event - 带名称空间前缀的事件名。
   * @param params - 事件参数；按事件契约校验后发送。
   * @throws {@link ProtocolError}，当事件未协商、未授权或负载校验失败时。
   */
  emit(event: string, params: unknown): void
  /** 当前会话的只读快照。 */
  session: Readonly<SessionInfo>
  /** 本次请求的取消信号；对端取消或连接终止时中止。 */
  signal: AbortSignal
}

/**
 * 扩展处理器集合；键必须与契约方法一一对应。
 *
 * 参数为 `params.decode` 的结果，返回值经 `result.encode` 编码后发送；
 * 处理器异常由服务端归一化为线上错误响应，不得携带内部细节。
 *
 * @example
 * ```ts
 * const handlers: ExtensionHandlers = {
 *   'demo.echo': async (params, context) => {
 *     context.emit('demo.changed', { at: Date.now() })
 *     return params
 *   },
 * }
 * ```
 */
export type ExtensionHandlers = Readonly<
  Record<
    string,
    (params: any, context: HandlerContext) => Promise<unknown> | unknown
  >
>

/** 已注册扩展：契约与宿主处理器的冻结绑定结果。 */
export interface RegisteredExtension {
  /** 注册时冻结的扩展契约。 */
  readonly contract: Readonly<ExtensionContract>
  /** 与契约方法一一对应的宿主处理器。 */
  readonly handlers: ExtensionHandlers
}

/**
 * 宿主认证钩子；会话认证时由服务端调用。
 *
 * 校验通过时返回主体；抛出异常视为认证失败（对端收到
 * `AUTHENTICATION_FAILED`），取消信号中止时收到 `REQUEST_CANCELLED`。
 *
 * @param credentials - 客户端发送的凭据原值；结构由宿主与客户端约定。
 * @param context - 认证上下文：`origin` 为接入来源（可能缺失），`signal` 为请求取消信号。
 * @returns 已认证主体。
 * @example
 * ```ts
 * const authenticate: Authenticate = async (credentials, { signal }) => {
 *   const principal = await host.verify(credentials, signal)
 *   if (!principal) throw new Error('invalid credentials')
 *   return principal
 * }
 * ```
 */
export type Authenticate = (
  credentials: unknown,
  context: { origin?: string; signal: AbortSignal },
) => Promise<Principal>
