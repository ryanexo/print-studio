import type { IErrorCapturer } from './types/capturer'
import type { IErrorHandler } from './types/handler'

function normalizeError(reason: unknown): Error {
  if (reason instanceof Error) {
    return reason
  }

  return new Error(typeof reason === 'string' ? reason : '未知异常', {
    cause: reason,
  })
}

export function createErrorCapturer(handler: IErrorHandler): IErrorCapturer {
  const capture: IErrorCapturer['capture'] = (resolvable, context) => {
    return handler.handle(normalizeError(resolvable), context)
  }

  return { capture }
}
