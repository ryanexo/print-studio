import { isAxiosError } from 'axios'

import { HttpResponseError } from './exceptions'

function readResponseMessage(
  data: unknown,
  fields: readonly ('message' | 'msg')[],
): string | undefined {
  if (typeof data !== 'object' || data === null) {
    return undefined
  }

  const payload = data as Record<string, unknown>
  for (const field of fields) {
    const value = payload[field]
    if (typeof value === 'string' && value.trim()) {
      return value
    }
  }

  return undefined
}

export function extractErrorMessage(error: unknown): string {
  if (error instanceof HttpResponseError) {
    return (
      readResponseMessage(error.response.data, ['msg', 'message']) ??
      error.message
    )
  }

  if (isAxiosError(error)) {
    return (
      readResponseMessage(error.response?.data, ['message', 'msg']) ??
      error.message
    )
  }

  if (error instanceof Error) {
    return error.message
  }

  return typeof error === 'string' ? error : '请求失败，请稍后重试'
}
