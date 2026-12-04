import { AppError } from './app-error'

export class SilentError<T> extends AppError {
  constructor(public readonly context: T) {
    super('Silent Error')
  }
}
