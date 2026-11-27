/** 校验可用于 WebSocket URL 的 IPv4 或 IPv6 监听地址，不接受通配地址。 */
export function isListenAddress(host: string): boolean {
  if (!host.includes(':')) {
    const octets = host.split('.')
    return (
      host !== '0.0.0.0' &&
      octets.length === 4 &&
      octets.every(
        (octet) => /^(0|[1-9][0-9]{0,2})$/.test(octet) && Number(octet) <= 255,
      )
    )
  }
  if (!/^[\da-f:.]+$/i.test(host)) {
    return false
  }
  try {
    return new URL(`http://[${host}]`).hostname !== '[::]'
  } catch {
    return false
  }
}

/** 判断当前监听地址能否省略 TLS，与连接服务的回环规则一致。 */
export function requiresTls(host: string): boolean {
  return host !== '127.0.0.1' && host !== '::1'
}

/** 判断数值能否用作显式监听端口。 */
export function isListenPort(port: unknown): port is number {
  return (
    typeof port === 'number' &&
    Number.isInteger(port) &&
    port >= 1 &&
    port <= 65535
  )
}

/** 将只含十进制数字的端口文本转换为已校验的监听端口。 */
export function parseListenPort(value: string): number | undefined {
  const text = value.trim()
  const port = Number(text)
  return /^[0-9]+$/.test(text) && isListenPort(port) ? port : undefined
}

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
