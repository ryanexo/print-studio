import type { ErrorRule } from '../core'

import { isSilentException } from '../exceptions/SilentException'

/** 内置静默规则：命中 {@link SilentException} 的错误按已处理处理并跳过上报。 */
export const silentExceptionRule: ErrorRule = {
  handle: function handle() {
    return { code: 'silent', handled: true, report: false }
  },
  match: function match(event) {
    return isSilentException(event.error)
  },
}
