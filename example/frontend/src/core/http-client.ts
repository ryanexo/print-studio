import { trans } from '@printstack/print-studio'

export async function request(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(url, init)
  if (response.ok) {
    return response
  }

  let message = trans('example.errors.httpFailure', { status: response.status })
  if (response.headers.get('content-type')?.includes('application/json')) {
    const body: unknown = await response.json()
    if (
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
    ) {
      message = body.message
    }
  }
  throw new Error(message)
}

export async function requestJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await request(url, init)
  return response.json()
}
