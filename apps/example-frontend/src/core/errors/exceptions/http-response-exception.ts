import type { AxiosResponse } from 'axios'

import { AppException } from './app-exception'

/**
 * 响应阶段异常：收到错误状态码或非法响应体。
 * 上下文为原始 AxiosResponse。
 */
export class HttpResponseException extends AppException<AxiosResponse> {}
