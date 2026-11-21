import type { AxiosError } from 'axios'

import { AppException } from './app-exception'

/**
 * 请求阶段异常：请求发起失败（网络不可达、请求被拒等），未收到响应。
 * 上下文为原始 AxiosError。
 */
export class HttpRequestException extends AppException<AxiosError> {}
