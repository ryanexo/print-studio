import { trans } from '@printstack/print-studio'

function hasJsonContent(response: Response): boolean {
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]
  return /^application\/(?:[\w.+-]+\+)?json$/i.test(mediaType?.trim() ?? '')
}

export async function request(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(url, init)
  if (response.ok) {
    return response
  }

  let message = trans('example.errors.httpFailure', { status: response.status })
  if (hasJsonContent(response)) {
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
  if (!hasJsonContent(response)) {
    throw new Error(trans('example.errors.invalidApiResponse'))
  }
  return response.json()
}
