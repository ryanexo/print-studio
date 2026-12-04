import type { CaptureContext } from './capturer'

export interface IErrorHandler {
  handle(error: Error, context: CaptureContext): boolean
}
