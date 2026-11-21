import type { AxiosRequestConfig, AxiosResponse } from 'axios'

declare module 'axios' {
  interface AxiosRequestConfig {
    /** 是否解包 JSON 信封，默认为 true。 */
    unwrapResponse?: boolean
  }
}

export interface HttpResponse<T = unknown> {
  code: string
  data?: T
  msg: string
}

export type QueryConfig = Omit<AxiosRequestConfig, 'signal'> & {
  signal?: AbortSignal
}

export interface QueryResult<T> {
  abort(): void
  response: Promise<AxiosResponse<T>>
  result: Promise<T>
  signal: AbortSignal
}

/**
 * HTTP 客户端可插拔策略。
 */
export interface HttpClientPolicies {
  validator: HttpClientValidator
}

/**
 * 响应体校验策略：判断响应是否为需要解包的 JSON 信封。
 */
export interface HttpClientValidator {
  isValidJsonData(response: unknown): response is HttpResponse
}
