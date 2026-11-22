import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import { AxiosError, CanceledError } from 'axios'
import { describe, expect, it, vi } from 'vitest'

import type { HttpResponse } from '../core/http-client'

import { orderApi } from '../api'
import { templateApi } from '../api/template'
import { HttpRequestException, HttpResponseException } from '../core/errors'
import { createHttpClient, defineQuery } from '../core/http-client'

function createJsonAdapter(data: unknown, mediaType = 'application/json') {
  return vi.fn(
    async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const response: AxiosResponse = {
        config,
        data,
        headers: { 'content-type': mediaType },
        status: 200,
        statusText: 'OK',
      }
      return response
    },
  )
}

function createStatusAdapter(status: number, data: unknown) {
  return vi.fn(
    async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const response: AxiosResponse = {
        config,
        data,
        headers: { 'content-type': 'application/json' },
        status,
        statusText: '',
      }
      if (status >= 200 && status < 300) {
        return response
      }
      throw new AxiosError(
        `Request failed with status code ${status}`,
        status < 500 ? AxiosError.ERR_BAD_REQUEST : AxiosError.ERR_BAD_RESPONSE,
        config,
        undefined,
        response,
      )
    },
  )
}

function createPendingResponse(
  config: InternalAxiosRequestConfig,
): Promise<AxiosResponse> {
  return new Promise((_resolve, reject) => {
    const signal = config.signal
    if (!(signal instanceof AbortSignal)) {
      return
    }
    signal.addEventListener('abort', () => {
      reject(new CanceledError('canceled', config, 'ERR_CANCELED'))
    })
  })
}

describe('example HTTP client', () => {
  it('resolves the raw response body for a JSON media type with parameters', async () => {
    const adapter = createJsonAdapter(
      JSON.stringify({ items: [] }),
      'Application/JSON; charset=utf-8',
    )
    await expect(orderApi.list({}, { adapter }).result).resolves.toEqual({
      items: [],
    })
  })

  it('explains an unexpected non-JSON response from the API port', async () => {
    const adapter = createJsonAdapter('unexpected bytes', 'text/html')
    await expect(orderApi.list({}, { adapter }).result).rejects.toThrow(
      'EXAMPLE_API_PORT',
    )
  })

  it('rejects a media type that merely starts with application/json', async () => {
    const adapter = createJsonAdapter('{}', 'application/json-invalid')
    await expect(orderApi.list({}, { adapter }).result).rejects.toThrow(
      'EXAMPLE_API_PORT',
    )
  })

  it.each(['', 'not JSON'])(
    'rejects invalid JSON in a successful response: %j',
    async (body) => {
      const adapter = createJsonAdapter(body)
      await expect(
        orderApi.list(undefined, { adapter }).result,
      ).rejects.toThrow('无效的 JSON')
    },
  )

  it('decodes raw JSON and keeps a valid empty JSON string', async () => {
    const adapter = createJsonAdapter('""')
    await expect(orderApi.list(undefined, { adapter }).result).resolves.toBe('')
  })

  it('preserves the HTTP status when the error body is malformed JSON', async () => {
    const adapter = createStatusAdapter(502, 'not JSON')
    await expect(orderApi.list(undefined, { adapter }).result).rejects.toThrow(
      '请求失败：502',
    )
  })

  it('does not leave a second rejected promise when awaiting only the response', async () => {
    const adapter = createStatusAdapter(404, null)
    const query = orderApi.list(undefined, { adapter })
    await expect(query.response).rejects.toBeInstanceOf(HttpResponseException)
  })

  it('does not unwrap a payload with incompatible envelope fields', async () => {
    const payload = { code: 200, data: [], msg: 'ok' }
    const adapter = createJsonAdapter(payload)
    await expect(orderApi.list(undefined, { adapter }).result).resolves.toEqual(
      payload,
    )
  })

  it('normalizes a no-content response to undefined', async () => {
    const adapter = createStatusAdapter(204, '')
    await expect(
      templateApi.remove('t1', { adapter }).result,
    ).resolves.toBeUndefined()
  })

  it('maps an HTTP error status to HttpResponseException preferring the backend message', async () => {
    const adapter = createStatusAdapter(
      404,
      JSON.stringify({ message: '模板不存在' }),
    )
    const query = templateApi.get('missing', { adapter })

    await expect(query.result).rejects.toBeInstanceOf(HttpResponseException)
    await expect(query.result).rejects.toThrow('模板不存在')
  })

  it('falls back to the status message when the error body has no message', async () => {
    const adapter = createStatusAdapter(500, null)
    await expect(templateApi.get('t1', { adapter }).result).rejects.toThrow(
      '请求失败：500',
    )
  })

  it('maps a network failure to HttpRequestException', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config)
    })
    const query = orderApi.list({}, { adapter })

    await expect(query.result).rejects.toBeInstanceOf(HttpRequestException)
    await expect(query.result).rejects.toThrow('网络请求失败')
  })

  it('unwraps a JSON envelope response body', async () => {
    const adapter = createJsonAdapter({
      code: '00000',
      data: { total: 0 },
      msg: 'ok',
    })
    await expect(orderApi.list({}, { adapter }).result).resolves.toEqual({
      total: 0,
    })
  })

  it('keeps the envelope body when unwrapResponse is disabled', async () => {
    const adapter = createJsonAdapter({
      code: '00000',
      data: { total: 0 },
      msg: 'ok',
    })
    await expect(
      orderApi.list({}, { adapter, unwrapResponse: false }).result,
    ).resolves.toEqual({ code: '00000', data: { total: 0 }, msg: 'ok' })
  })

  it('aborts a pending query through the facade', async () => {
    const adapter = vi.fn((config: InternalAxiosRequestConfig) => {
      return createPendingResponse(config)
    })
    const query = orderApi.list({}, { adapter })
    const expectation = expect(query.result).rejects.toThrow()

    query.abort()
    await expectation
    expect(query.signal.aborted).toBe(true)
  })

  it('rejects a query when the external signal aborts', async () => {
    const controller = new AbortController()
    const adapter = vi.fn((config: InternalAxiosRequestConfig) => {
      return createPendingResponse(config)
    })
    const query = orderApi.list({}, { adapter, signal: controller.signal })
    const expectation = expect(query.result).rejects.toThrow()

    controller.abort()
    await expectation
    expect(query.signal.aborted).toBe(true)
  })

  it('rejects a query created with an already-aborted external signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const adapter = vi.fn(createJsonAdapter({ code: '00000', data: {} }))
    const query = orderApi.list({}, { adapter, signal: controller.signal })

    expect(query.signal.aborted).toBe(true)
    await expect(query.result).rejects.toThrow()
    expect(adapter).not.toHaveBeenCalled()
  })

  it('releases the external abort listener after a successful query', async () => {
    const controller = new AbortController()
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener')
    const adapter = createJsonAdapter({
      code: '00000',
      data: { total: 0 },
      msg: 'ok',
    })
    const query = orderApi.list({}, { adapter, signal: controller.signal })

    await expect(query.result).resolves.toEqual({ total: 0 })
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function))
    controller.abort()
    expect(query.signal.aborted).toBe(false)
  })

  it('honours an injected validator policy over the default one', async () => {
    const adapter = createJsonAdapter({ code: 'X', data: { ok: true } })
    const client = createHttpClient(
      { adapter },
      {
        validator: {
          isValidJsonData: (response): response is HttpResponse => {
            return (
              response !== null &&
              typeof response === 'object' &&
              Reflect.has(response, 'code')
            )
          },
        },
      },
    )

    const response = await client.get('/api/envelope')
    expect(response.data).toEqual({ ok: true })
  })

  it('exposes the full response alongside the result', async () => {
    const adapter = createJsonAdapter({ items: [] })
    const query = orderApi.list({}, { adapter })

    const response = await query.response
    expect(response.status).toBe(200)
    expect(response.data).toEqual({ items: [] })
    await expect(query.result).resolves.toEqual({ items: [] })
  })

  it('merges endpoint-level defaultConfig with the per-call config', async () => {
    const adapter = vi.fn(
      async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        const response: AxiosResponse = {
          config,
          data: '""',
          headers: { 'content-type': 'application/json' },
          status: 200,
          statusText: 'OK',
        }
        return response
      },
    )
    const get = defineQuery<string, string>(
      (httpClient, id, config) => {
        return httpClient.get(`/api/templates/${id}`, config)
      },
      { params: { locale: 'zh-CN' } },
    )

    const query = get('42', { adapter })
    await query.result
    expect(adapter.mock.calls[0]?.[0].params).toEqual({ locale: 'zh-CN' })

    const overridden = get('42', { adapter, params: { locale: 'en-US' } })
    await overridden.result
    expect(adapter.mock.calls[1]?.[0].params).toEqual({ locale: 'en-US' })
  })
})
