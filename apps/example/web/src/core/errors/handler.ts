import { isCancel } from 'axios'

import type { IErrorHandler } from './types/handler'

import { AppError, SilentError } from './exceptions'
import { extractErrorMessage } from './utils'

export function createErrorHandler(
  notifyError: (message: string) => void,
): IErrorHandler {
  const handle: IErrorHandler['handle'] = (error) => {
    if (error instanceof SilentError || isCancel(error)) {
      return true
    }

    if (error instanceof AppError) {
      notifyError(extractErrorMessage(error))
      return true
    }

    return false
  }

  return { handle }
}
