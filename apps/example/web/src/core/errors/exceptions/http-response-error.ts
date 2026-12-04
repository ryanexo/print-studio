import type { AxiosResponse } from 'axios'

import { AppError } from './app-error'

export class HttpResponseError extends AppError {
  constructor(
    public readonly response: AxiosResponse<unknown>,
    options?: ErrorOptions,
  ) {
    super('服务器错误，请稍后再试', options)
  }
}
