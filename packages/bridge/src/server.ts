import type { HandlerContext, Server } from '@printstack/protocol'

import type { DesktopInfo, DesktopInfoKey } from './contracts/desktop-info'
import type { MethodParams, MethodResult } from './contracts/method'

import {
  desktopInfoContract,
  desktopUpdateContract,
  pairingContract,
  printClientContract,
} from './contracts'
import { isDesktopInfoKey } from './contracts/desktop-info'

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

/** Desktop 为认证前查询显式开放的字段读取器。 */
export type DesktopInfoReaders = {
  [K in DesktopInfoKey]?: () => DesktopInfo[K]
}

/** 注册公开信息扩展；只读取请求中已声明且已注册的字段。 */
export function registerDesktopInfo(
  server: Server,
  readers: DesktopInfoReaders,
): void {
  const registered = { ...readers }
  server.registerExtension(desktopInfoContract, {
    'desktop-info.get'({
      keys,
    }: MethodParams<(typeof desktopInfoContract.methods)['desktop-info.get']>) {
      return Object.fromEntries(
        keys.flatMap((key) => {
          const read =
            isDesktopInfoKey(key) && Object.hasOwn(registered, key)
              ? registered[key]
              : undefined
          return read ? [[key, read()] as const] : []
        }),
      )
    },
  })
}

type UpdateHandlers = {
  [K in keyof typeof desktopUpdateContract.methods]: (
    params: MethodParams<(typeof desktopUpdateContract.methods)[K]>,
    context: HandlerContext,
  ) =>
    | MethodResult<(typeof desktopUpdateContract.methods)[K]>
    | Promise<MethodResult<(typeof desktopUpdateContract.methods)[K]>>
}

/** 离线更新宿主处理器；未提供检查处理器时不协商版本查询。 */
export type DesktopUpdateHandlers = Omit<UpdateHandlers, 'update.check'> &
  Partial<Pick<UpdateHandlers, 'update.check'>>

/** 注册独立于打印的可选离线更新扩展。 */
export function registerDesktopUpdate(
  server: Server,
  handlers: DesktopUpdateHandlers,
): void {
  const { 'update.check': check, ...transfer } = handlers
  if (check) {
    server.registerExtension(desktopUpdateContract, {
      ...transfer,
      'update.check': check,
    })
    return
  }
  const {
    methods: { 'update.check': _, ...methods },
    ...contract
  } = desktopUpdateContract
  server.registerExtension({ ...contract, methods }, transfer)
}
