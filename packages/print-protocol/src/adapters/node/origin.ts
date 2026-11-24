/**
 * 校验打印 WebSocket 可接受的网页来源。接受 HTTPS，以及使用 `localhost`、`127.0.0.1` 或 `[::1]` 的 HTTP。
 *
 * @param value - 规范化的来源字符串，仅含协议和主机，必要时含非默认端口。
 * @returns 校验通过的来源，可用于匹配允许列表。
 * @throws 无法解析、不是规范化来源，或协议与主机组合不受支持时抛出错误。
 * @example
 * ```ts
 * const origin = parseOrigin('http://localhost:5173')
 * ```
 */
export function parseOrigin(value: string): string {
  const url = new URL(value)
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (
    url.origin !== value ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
  ) {
    throw new Error('Invalid web origin')
  }
  return url.origin
}
