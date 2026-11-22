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
    const external = config?.signal
    const signal = controller.signal

    if (external?.aborted) {
      forwardAbort()
    } else {
      external?.addEventListener('abort', forwardAbort, { once: true })
    }

    const response = execute()
    if (external && !signal.aborted) {
      void response.then(removeAbortListener, removeAbortListener)
    }

    let result: Promise<R> | undefined

    function forwardAbort(): void {
      controller.abort(external?.reason)
    }

    function removeAbortListener(): void {
      external?.removeEventListener('abort', forwardAbort)
    }

    async function execute(): Promise<AxiosResponse<R>> {
      return query(httpClient, data, { ...defaultConfig, ...config, signal })
    }

    return {
      abort() {
        removeAbortListener()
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
