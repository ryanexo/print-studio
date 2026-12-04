import type { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios'

import type { HttpResponse } from '@/core/http-client/types'

import { httpClient } from './client'

type RequestConfig = AxiosRequestConfig<unknown, object>

export type QueryConfig<U extends boolean = boolean> = Omit<
  RequestConfig,
  'signal' | 'unwrapResponse'
> & {
  unwrapResponse?: U
}

export type UnwrapQueryResult<R, U extends boolean | undefined> = [U] extends [
  false,
]
  ? HttpResponse<R>
  : R

export interface QueryResult<T> {
  abort(): void
  result: Promise<T>
  signal: AbortSignal
}

export interface Query<T, R> {
  (
    httpClient: AxiosInstance,
    data: T,
    config: RequestConfig,
  ): Promise<AxiosResponse<R>>
}

export interface QueryNoData<R> {
  (httpClient: AxiosInstance, config: RequestConfig): Promise<AxiosResponse<R>>
}

function createQueryDefinition<R>(
  request: (signal: AbortSignal) => Promise<AxiosResponse<R>>,
): QueryResult<R> {
  const controller = new AbortController()
  const { signal } = controller

  const result = request(signal).then(({ data }) => data)

  return {
    abort: () => controller.abort(),
    result,
    signal,
  }
}

export function defineQuery<T, R = unknown, D extends boolean = true>(
  query: Query<T, R>,
  defaultConfig?: QueryConfig<D>,
) {
  function execute(data: T): QueryResult<UnwrapQueryResult<R, D>>
  function execute<C extends boolean = D>(
    data: T,
    config: QueryConfig<C>,
  ): QueryResult<UnwrapQueryResult<R, C>>
  function execute(
    data: T,
    config?: QueryConfig<boolean>,
  ): QueryResult<HttpResponse<R> | R> {
    return createQueryDefinition((signal) => {
      return query(httpClient, data, {
        ...defaultConfig,
        ...config,
        signal,
      })
    })
  }

  return execute
}

export function defineQueryNoData<R = unknown, D extends boolean = true>(
  query: QueryNoData<R>,
  defaultConfig?: QueryConfig<D>,
) {
  function execute(): QueryResult<UnwrapQueryResult<R, D>>
  function execute<C extends boolean = D>(
    config: QueryConfig<C>,
  ): QueryResult<UnwrapQueryResult<R, C>>
  function execute(
    config?: QueryConfig<boolean>,
  ): QueryResult<HttpResponse<R> | R> {
    return createQueryDefinition((signal) => {
      return query(httpClient, {
        ...defaultConfig,
        ...config,
        signal,
      })
    })
  }

  return execute
}
