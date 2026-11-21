/**
 * HTTP 客户端出口：API 端点定义机制与可注入策略的客户端工厂。
 * httpClient 实例保持模块私有，请求统一经 defineQuery 门面发起，
 * 以保证 media-type 守卫、信封解包与异常归一化不被绕过。
 */
export { createHttpClient } from './client'
export { defineQuery, defineQueryNoData } from './query'
export type {
  HttpResponse,
  QueryConfig,
  QueryResult,
} from './types/http-client'
