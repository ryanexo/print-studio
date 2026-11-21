import type {
  HttpClientPolicies,
  HttpClientValidator,
  HttpResponse,
} from '../types/http-client'

export function createHttpClientDefaultPolicies(): HttpClientPolicies {
  return {
    validator: createResponseValidator(),
  }
}

function createResponseValidator(): HttpClientValidator {
  const isValidJsonData: HttpClientValidator['isValidJsonData'] = (
    response,
  ): response is HttpResponse => {
    if (response === null || typeof response !== 'object') {
      return false
    }

    return (
      'code' in response &&
      typeof response.code === 'string' &&
      'msg' in response &&
      typeof response.msg === 'string'
    )
  }

  return { isValidJsonData }
}
