import { afterEach, describe, expect, it, vi } from 'vitest'

import { requestJson } from '../../apps/example-frontend/src/core/http-client'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('example API client', () => {
  it('explains an unexpected non-JSON response from the API port', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unexpected bytes')),
    )
    await expect(requestJson('/api/orders')).rejects.toThrow('EXAMPLE_API_PORT')
  })

  it('rejects a media type that merely starts with application/json', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{}', {
            headers: { 'content-type': 'application/json-invalid' },
          }),
      ),
    )
    await expect(requestJson('/api/orders')).rejects.toThrow('EXAMPLE_API_PORT')
  })

  it.each(['application/json', 'Application/Problem+JSON'])(
    'accepts the %s media type with parameters',
    async (mediaType) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response('{"items":[]}', {
              headers: { 'content-type': `${mediaType}; charset=utf-8` },
            }),
        ),
      )
      await expect(requestJson('/api/orders')).resolves.toEqual({ items: [] })
    },
  )
})
