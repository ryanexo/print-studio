import type { AxiosInstance, CreateAxiosDefaults } from 'axios'

import axios from 'axios'

import type { HttpClientPolicies } from './types/http-client'

import { installInterceptors } from './interceptor'
import { createHttpClientDefaultPolicies } from './providers/policy'

/**
 * 创建携带统一拦截器的 HTTP 客户端：策略可注入，缺省使用模块默认策略。
 * 端点路径为相对路径（/api/...），开发环境经 vite 代理转发至 example-backend。
 */
function createHttpClient(
  config?: CreateAxiosDefaults,
  policies: HttpClientPolicies = createHttpClientDefaultPolicies(),
): AxiosInstance {
  const httpClient = axios.create({
    responseType: 'text',
    timeout: 30_000,
    ...config,
  })

  installInterceptors(httpClient, policies)

  return httpClient
}

const httpClient = createHttpClient()

export { createHttpClient, httpClient }
