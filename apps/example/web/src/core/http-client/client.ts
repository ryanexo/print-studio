import type { AxiosInstance } from 'axios'

import axios from 'axios'

import type { HttpClientPolicies } from './policies'

import { registerInterceptors } from './interceptors'
import { createDefaultHttpClientPolicies } from './policies'

function createHttpClient(policies: HttpClientPolicies): AxiosInstance {
  const client = axios.create({
    baseURL: import.meta.env.VITE_API_URL_PREFIX || '/api',
    headers: {
      'Content-Type': 'application/json',
    },
    timeout: 1000 * 10,
  })

  registerInterceptors(client, policies)

  return client
}

export const httpClient = createHttpClient(createDefaultHttpClientPolicies())
