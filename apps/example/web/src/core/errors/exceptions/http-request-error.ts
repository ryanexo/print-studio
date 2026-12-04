import type { AxiosError } from 'axios'

import { AppError } from './app-error'

export class HttpRequestError extends AppError {
  constructor(public readonly error: AxiosError) {
    super('请求出错，建议稍后重试', { cause: error })
  }
}
