import type { ErrorRule } from '../core'

import { isSilentException } from '../exceptions/SilentException'

export const silentExceptionRule: ErrorRule = {
  handle: function handle() {
    return { code: 'silent', handled: true, report: false }
  },
  match: function match(event) {
    return isSilentException(event.error)
  },
}
