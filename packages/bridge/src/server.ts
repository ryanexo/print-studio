import type { HandlerContext, Server } from '@printstack/protocol'

import { printClientContract } from './contracts'

type Methods = typeof printClientContract.methods
/** 宿主提供的类型化业务处理器，协议层负责应用参数与结果校验。 */
export type PrintClientHandlers = {
  [K in keyof Methods]: (
    params: ReturnType<Methods[K]['params']['decode']>,
    context: HandlerContext,
  ) =>
    | Promise<ReturnType<Methods[K]['result']['decode']>>
    | ReturnType<Methods[K]['result']['decode']>
}

/** 将打印业务契约和处理器注册到 协议服务。 */
export function registerPrintClient(
  server: Server,
  handlers: PrintClientHandlers,
): void {
  server.registerExtension(printClientContract, handlers)
}
