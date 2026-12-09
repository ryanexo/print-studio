import type { MethodParams } from '../contracts/method'
import type { PreparedSubmission } from '../contracts/submission'
import type { PrintClientCapabilities } from './types'

import {
  desktopInfoContract,
  desktopUpdateContract,
  pairingContract,
  printClientContract,
} from '../contracts'

/** 正式会话协商的契约；公开查询可以借用该会话，不要求重新认证。 */
export const desktopExtensions = [
  printClientContract,
  pairingContract,
  desktopUpdateContract,
  desktopInfoContract,
] as const

const businessMethods = Object.freeze({
  ...printClientContract.methods,
  ...desktopUpdateContract.methods,
})

export type BusinessMethod = keyof typeof businessMethods
export type Methods = typeof businessMethods & typeof pairingContract.methods
// 预备好的提交只在 SDK 到发送编解码器之间传递，宿主收到的仍是共享契约类型。
export type Outgoing<K extends keyof Methods> = K extends 'print.jobs.submit'
  ? PreparedSubmission
  : MethodParams<Methods[K]>

export function supportsDesktopSession(methods: readonly string[]) {
  return methods.some((method) => Object.hasOwn(businessMethods, method))
}

/** 仅描述协商结果，不代表已授权或设备可用。 */
export function desktopCapabilities(
  methods: readonly string[],
): PrintClientCapabilities {
  return {
    print: methods.includes('print.jobs.submit'),
    updateCheck: methods.includes('update.check'),
    updateUpload: [
      'update.offer',
      'update.append',
      'update.finish',
      'update.cancel',
    ].every((name) => methods.includes(name)),
  }
}
