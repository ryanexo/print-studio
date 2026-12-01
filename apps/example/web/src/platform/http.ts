import axios from 'axios'

export const http = axios.create({ baseURL: '/api', timeout: 15000 })

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error))
    return error.response?.data?.message || error.message
  return error instanceof Error ? error.message : '请求失败，请稍后重试'
}
