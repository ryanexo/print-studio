import type { HandlerContext, Server } from '@printstack/protocol'

import type { MethodParams, MethodResult } from './contracts/method'

import {
  desktopUpdateContract,
  pairingContract,
  printClientContract,
} from './contracts'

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

/** 安装包提议、分块传输和取消的宿主处理器。 */
export type DesktopUpdateHandlers = {
  [K in keyof typeof desktopUpdateContract.methods]: (
    params: MethodParams<(typeof desktopUpdateContract.methods)[K]>,
    context: HandlerContext,
  ) =>
    | MethodResult<(typeof desktopUpdateContract.methods)[K]>
    | Promise<MethodResult<(typeof desktopUpdateContract.methods)[K]>>
}

/** 注册独立于打印的可选离线更新扩展。 */
export function registerDesktopUpdate(
  server: Server,
  handlers: DesktopUpdateHandlers,
): void {
  server.registerExtension(desktopUpdateContract, handlers)
}
