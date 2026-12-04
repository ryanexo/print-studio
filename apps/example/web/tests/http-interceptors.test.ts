import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import axios, { AxiosError, AxiosHeaders, CanceledError } from 'axios'
import { describe, expect, it, vi } from 'vitest'

import type { HttpClientPolicies } from '../src/core/http-client/policies'
import type { HttpResponse } from '../src/core/http-client/types'

import {
  HttpRequestError,
  HttpResponseError,
} from '../src/core/errors/exceptions'
import { extractErrorMessage } from '../src/core/errors/utils'
import { registerInterceptors } from '../src/core/http-client/interceptors'

const policies: HttpClientPolicies = {
  notifier: { sendSuccessMessage: () => {} },
  validator: {
    isValidCode: (code) => code === 'OK',
    isValidJsonData: (value): value is HttpResponse =>
      typeof value === 'object' &&
      value !== null &&
      'code' in value &&
      'msg' in value,
  },
}

function createResponse(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
): AxiosResponse {
  return { config, data, headers: new AxiosHeaders(), status, statusText: '' }
}

describe('HTTP error normalization', () => {
  it('keeps the original Axios error for failures without a response', async () => {
    const source = new AxiosError('Network Error')
    const client = axios.create({ adapter: () => Promise.reject(source) })
    registerInterceptors(client, policies)

    const error = await client.get('/').catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(HttpRequestError)
    expect((error as HttpRequestError).error).toBe(source)
  })

  it('keeps the HTTP response and original Axios cause', async () => {
    const response = createResponse(
      { headers: new AxiosHeaders() },
      { message: 'Service unavailable' },
      503,
    )
    const source = new AxiosError(
      'Request failed',
      undefined,
      undefined,
      undefined,
      response,
    )
    const client = axios.create({ adapter: () => Promise.reject(source) })
    registerInterceptors(client, policies)

    const error = await client.get('/').catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(HttpResponseError)
    expect((error as HttpResponseError).response).toBe(response)
    expect((error as HttpResponseError).cause).toBe(source)
    expect(extractErrorMessage(error)).toBe('Service unavailable')
  })

  it('keeps the business response even without an Axios error', async () => {
    const sendSuccessMessage = vi.fn()
    const data = { code: 'FAILED', msg: 'Invalid operation' }
    const client = axios.create({
      adapter: async (config) => createResponse(config, data),
    })
    registerInterceptors(client, {
      ...policies,
      notifier: { sendSuccessMessage },
    })

    const error = await client
      .get('/', { successMessage: true })
      .catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(HttpResponseError)
    expect((error as HttpResponseError).response.data).toEqual(data)
    expect(extractErrorMessage(error)).toBe('Invalid operation')
    expect(sendSuccessMessage).not.toHaveBeenCalled()
  })

  it('notifies once and unwraps a successful business response', async () => {
    const sendSuccessMessage = vi.fn()
    const data = { code: 'OK', data: { id: 1 }, msg: 'OK' }
    const client = axios.create({
      adapter: async (config) => createResponse(config, data),
    })
    registerInterceptors(client, {
      ...policies,
      notifier: { sendSuccessMessage },
    })

    const response = await client.get('/', { successMessage: 'Saved' })

    expect(response.data).toEqual(data.data)
    expect(sendSuccessMessage).toHaveBeenCalledExactlyOnceWith('Saved')
  })

  it.each([
    [{ message: 'HTTP error', msg: 'Business error' }, 'Business error'],
    [{ message: 'HTTP error', msg: '  ' }, 'HTTP error'],
    [{ message: false, msg: 123 }, '服务器错误，请稍后再试'],
    [null, '服务器错误，请稍后再试'],
  ])('extracts a display message from %j', (data, expected) => {
    const response = createResponse({ headers: new AxiosHeaders() }, data)
    expect(extractErrorMessage(new HttpResponseError(response))).toBe(expected)
  })

  it.each([
    [{ message: 'HTTP error', msg: 'Business error' }, 'HTTP error'],
    [{ message: ' ', msg: 'Business error' }, 'Business error'],
    [null, 'Request failed'],
  ])(
    'extracts a message from a raw Axios error with payload %j',
    (data, expected) => {
      const response = createResponse(
        { headers: new AxiosHeaders() },
        data,
        400,
      )
      const error = new AxiosError(
        'Request failed',
        undefined,
        undefined,
        undefined,
        response,
      )
      expect(extractErrorMessage(error)).toBe(expected)
    },
  )

  it.each([new CanceledError(), new TypeError('Unexpected error')])(
    'does not wrap %s',
    async (source) => {
      const client = axios.create({ adapter: () => Promise.reject(source) })
      registerInterceptors(client, policies)

      await expect(client.get('/')).rejects.toBe(source)
    },
  )
})
