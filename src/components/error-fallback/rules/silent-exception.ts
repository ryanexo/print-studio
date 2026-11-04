import type { ErrorRule } from '../core'

import { isSilentException } from '../exceptions/SilentException'

export const silentExceptionRule: ErrorRule = {
  match: function match(event) {
    return isSilentException(event.error)
  },
  handle: function handle() {
    return { handled: true, report: false, code: 'silent' }
  },
}
