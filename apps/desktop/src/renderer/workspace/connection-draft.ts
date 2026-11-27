/** 校验来源格式；最终来源限制由主进程的协议解析器执行。 */
export function isAllowedOrigin(origin: string): boolean {
  try {
    const url = new URL(origin)
    const local = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    return (
      url.origin === origin &&
      (url.protocol === 'https:' || (local && url.protocol === 'http:'))
    )
  } catch {
    return false
  }
}
