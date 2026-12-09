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

/** 仅接受由协议、主机及可选非默认端口组成的规范 HTTP(S) 网页来源。 */
export function isHttpWebOrigin(value: string): boolean {
  try {
    const url = new URL(value)
    const supported = url.protocol === 'http:' || url.protocol === 'https:'
    return supported && url.origin === value
  } catch {
    return false
  }
}
