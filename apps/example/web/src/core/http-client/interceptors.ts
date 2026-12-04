import type { AxiosInstance } from 'axios'

import { isAxiosError, isCancel } from 'axios'

import type { HttpClientPolicies } from './policies'

import { HttpRequestError, HttpResponseError } from '../errors/exceptions'

export function registerInterceptors(
  client: AxiosInstance,
  policies: HttpClientPolicies,
): void {
  client.interceptors.response.use((response) => {
    const data = response.data

    if (policies.validator.isValidJsonData(data)) {
      if (!policies.validator.isValidCode(data.code)) {
        throw new HttpResponseError(response)
      }
      if (response.config.unwrapResponse !== false) {
        response.data = data.data
      }
    }

    policies.notifier.sendSuccessMessage(response.config?.successMessage)
    return response
  })

  client.interceptors.response.use(undefined, (rejection) => {
    if (!isAxiosError(rejection) || isCancel(rejection)) {
      throw rejection
    }

    if (rejection.response) {
      throw new HttpResponseError(rejection.response, {
        cause: rejection,
      })
    }

    throw new HttpRequestError(rejection)
  })
}
