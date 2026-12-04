import type { AxiosRequestConfig } from 'axios'

import { MessagePlugin } from 'tdesign-vue-next'

import type { HttpResponse } from '@/core/http-client/types'

import { trans } from '@/locales'

export interface HttpClientValidator {
  isValidCode(code: string): boolean
  isValidJsonData(response: unknown): response is HttpResponse
}

export interface HttpClientNotifier {
  sendSuccessMessage(message?: AxiosRequestConfig['successMessage']): void
}

export interface HttpClientPolicies {
  notifier: HttpClientNotifier
  validator: HttpClientValidator
}

export function createHttpClientValidator(): HttpClientValidator {
  return {
    isValidCode: (code) => code === 'SERVER-000-000000',
    isValidJsonData: (response: unknown): response is HttpResponse => {
      if (response === null || typeof response !== 'object') {
        return false
      }
      return (
        'code' in response &&
        typeof response.code === 'string' &&
        'msg' in response &&
        typeof response.msg === 'string'
      )
    },
  }
}

export function createHttpClientNotifier(): HttpClientNotifier {
  return {
    sendSuccessMessage: (message) => {
      if (message === undefined) {
        return
      }
      const messageStr =
        message === true ? trans('common.http.success') : message
      void MessagePlugin.success(messageStr)
    },
  }
}

export function createDefaultHttpClientPolicies(): HttpClientPolicies {
  return {
    notifier: createHttpClientNotifier(),
    validator: createHttpClientValidator(),
  }
}
