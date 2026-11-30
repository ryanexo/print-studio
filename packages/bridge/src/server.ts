import type { HandlerContext, Server } from '@printstack/protocol'

import type { MethodParams, MethodResult } from './contracts/method'

import { pairingContract, printClientContract } from './contracts'

type Methods = typeof pairingContract.methods &
  typeof printClientContract.methods

/** 桌面宿主的类型化打印及授权处理器。 */
export type PrintClientHandlers = {
  [K in keyof Methods]: (
    params: MethodParams<Methods[K]>,
    context: HandlerContext,
  ) => MethodResult<Methods[K]> | Promise<MethodResult<Methods[K]>>
}

/** 将打印及授权扩展注册到桌面宿主服务。 */
export function registerPrintClient(
  server: Server,
  { 'pairing.pair': pair, ...print }: PrintClientHandlers,
): void {
  server.registerExtension(printClientContract, print)
  server.registerExtension(pairingContract, { 'pairing.pair': pair })
}
