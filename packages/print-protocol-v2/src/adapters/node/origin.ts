import type { IncomingMessage } from 'node:http'

/**
 * 校验请求来源是否在白名单内。
 *
 * @param origin - `Origin` 头原值；非浏览器客户端可能缺失。
 * @param allowed - 白名单；精确匹配含协议与端口。省略或为空时拒绝浏览器来源。
 * @param allowNoOrigin - 是否允许缺少 Origin 的非浏览器客户端。
 * @returns 允许接入时为真。
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowed?: readonly string[],
  allowNoOrigin = false,
): boolean {
  if (!origin) {
    return allowNoOrigin
  }
  return allowed?.includes(origin) ?? false
}

/**
 * 从升级请求提取来源。
 *
 * @param request - HTTP 升级请求。
 * @returns `Origin` 头原值；缺失时返回 `undefined`。
 */
export function originOf(request: IncomingMessage): string | undefined {
  const origin = request.headers.origin
  return typeof origin === 'string' ? origin : undefined
}
