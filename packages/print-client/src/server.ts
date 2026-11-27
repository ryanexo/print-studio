import type {
  HandlerContext,
  ProtocolServer,
} from '@printstack/protocol/server'

import { printClientContract } from './contracts.js'

type Methods = typeof printClientContract.methods
/** 宿主提供的类型化业务处理器，协议层负责应用参数与结果校验。 */
export type PrintClientHandlers = {
  [K in keyof Methods]: (
    params: ReturnType<Methods[K]['params']>,
    context: HandlerContext,
  ) =>
    Promise<ReturnType<Methods[K]['result']>> | ReturnType<Methods[K]['result']>
}

/** 将打印业务契约和处理器注册到 v2 服务。 */
export function registerPrintClient(
  server: ProtocolServer,
  handlers: PrintClientHandlers,
): void {
  server.registerExtension(printClientContract, handlers)
}
