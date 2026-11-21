import type { AxiosInstance, AxiosResponse } from 'axios'

import { isAxiosError, isCancel } from 'axios'

import type { HttpClientPolicies } from './types/http-client'

import { trans } from '../../locales'
import { HttpRequestException, HttpResponseException } from '../errors'

export function installInterceptors(
  httpClient: AxiosInstance,
  policies: HttpClientPolicies,
): void {
  withResponseValidation(httpClient, policies)
  withRejectionNormalization(httpClient)
}

/**
 * 响应校验：JSON media-type 守卫与 JSON 信封条件解包。
 */
function withResponseValidation(
  httpClient: AxiosInstance,
  policies: HttpClientPolicies,
): void {
  httpClient.interceptors.response.use((response) => {
    if (response.status === 204 || response.status === 205) {
      response.data = undefined
      return response
    }
    if (!hasJsonMediaType(response)) {
      throw new HttpResponseException(
        trans('errors.invalidApiResponse'),
      ).withContext(response)
    }

    const payload = readJsonResponse(response)
    response.data = payload
    if (
      policies.validator.isValidJsonData(payload) &&
      response.config.unwrapResponse !== false
    ) {
      response.data = payload.data
    }

    return response
  })
}

/**
 * 异常归一化：axios 失败统一映射为 HttpRequestException / HttpResponseException，
 * 取消类错误原样透传。
 */
function withRejectionNormalization(httpClient: AxiosInstance): void {
  httpClient.interceptors.response.use(undefined, (rejection) => {
    if (
      isCancel(rejection) ||
      rejection instanceof HttpRequestException ||
      rejection instanceof HttpResponseException
    ) {
      throw rejection
    }
    if (isAxiosError(rejection) && rejection.response) {
      throw createResponseException(rejection.response, rejection)
    }
    throw createRequestException(rejection)
  })
}

function createRequestException(rejection: unknown): HttpRequestException {
  const message = trans('errors.networkFailure')
  if (isAxiosError(rejection)) {
    return new HttpRequestException(message, rejection).withContext(rejection)
  }
  if (rejection instanceof Error) {
    return new HttpRequestException(message, rejection)
  }
  return new HttpRequestException(message)
}

function createResponseException(
  response: AxiosResponse,
  prev: Error,
): HttpResponseException {
  return new HttpResponseException(
    createResponseMessage(response),
    prev,
  ).withContext(response)
}

function createResponseMessage(response: AxiosResponse): string {
  const body = readErrorBody(response)
  if (
    body &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string'
  ) {
    return body.message
  }
  return trans('errors.httpFailure', { status: response.status })
}

function hasJsonMediaType(response: AxiosResponse): boolean {
  const rawMediaType = response.headers['content-type']
  const mediaType = typeof rawMediaType === 'string' ? rawMediaType : undefined
  const type = (mediaType ?? '').split(';', 1)[0]
  return /^application\/(?:[\w.+-]+\+)?json$/i.test(type.trim())
}

function readJsonResponse(response: AxiosResponse): unknown {
  const body: unknown = response.data
  if (body === undefined) {
    throw new HttpResponseException(
      trans('errors.invalidJsonResponse'),
    ).withContext(response)
  }
  if (typeof body !== 'string') {
    return body
  }

  try {
    return JSON.parse(body)
  } catch (error) {
    const cause = error instanceof Error ? error : undefined
    throw new HttpResponseException(
      trans('errors.invalidJsonResponse'),
      cause,
    ).withContext(response)
  }
}

function readErrorBody(response: AxiosResponse): unknown {
  if (!hasJsonMediaType(response)) {
    return undefined
  }
  try {
    return readJsonResponse(response)
  } catch (error) {
    if (!(error instanceof HttpResponseException)) {
      throw error
    }
    // 无法读取错误正文时，仍以原始 HTTP 状态构造异常。
    return undefined
  }
}
