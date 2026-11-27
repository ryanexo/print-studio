import type { ExtensionContract } from '../protocol/contract.js'

/** 经宿主认证的主体。 */
export interface Principal {
  id: string
  name?: string
}

/** 会话的只读快照。 */
export interface SessionInfo {
  id: string
  origin?: string
  principal?: Principal
}

/** 注册方法的上下文。 */
export interface HandlerContext {
  emit(event: string, params: unknown): void
  session: Readonly<SessionInfo>
  signal: AbortSignal
}

/** 扩展处理器集合；键必须与契约方法一致。 */
export type ExtensionHandlers = Readonly<
  Record<
    string,
    (params: any, context: HandlerContext) => Promise<unknown> | unknown
  >
>

/** 已注册扩展。 */
export interface RegisteredExtension {
  contract: ExtensionContract
  handlers: ExtensionHandlers
}

/** 宿主认证钩子。 */
export type Authenticate = (
  credentials: unknown,
  context: { origin?: string; signal: AbortSignal },
) => Promise<Principal>
