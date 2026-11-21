import type { AxiosInstance, AxiosResponse } from 'axios'

import type { QueryConfig, QueryResult } from './types/http-client'

import { httpClient } from './client'

type Query<T, R> = (
  httpClient: AxiosInstance,
  data: T,
  config: QueryConfig,
) => Promise<AxiosResponse<R>>

type QueryNoData<R> = (
  httpClient: AxiosInstance,
  config: QueryConfig,
) => Promise<AxiosResponse<R>>

type QueryDefaults = Omit<QueryConfig, 'signal'>

export function defineQuery<T, R>(
  query: Query<T, R>,
  defaultConfig?: QueryDefaults,
) {
  return (data: T, config?: QueryConfig): QueryResult<R> => {
    const controller = new AbortController()
    const signal = config?.signal
      ? AbortSignal.any([controller.signal, config.signal])
      : controller.signal
    const response = execute()
    let result: Promise<R> | undefined

    async function execute(): Promise<AxiosResponse<R>> {
      return query(httpClient, data, { ...defaultConfig, ...config, signal })
    }

    return {
      abort() {
        controller.abort()
      },
      response,
      // 仅在读取 result 时派生 Promise，避免仅消费 response 时出现未处理的拒绝。
      get result() {
        return (result ??= response.then((resolved) => resolved.data))
      },
      signal,
    }
  }
}

export function defineQueryNoData<R>(
  query: QueryNoData<R>,
  defaultConfig?: QueryDefaults,
) {
  const execute = defineQuery<undefined, R>((client, _data, config) => {
    return query(client, config)
  }, defaultConfig)

  return (config?: QueryConfig): QueryResult<R> => execute(undefined, config)
}
