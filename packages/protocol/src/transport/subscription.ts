import type { TextTransport, TransportListener } from './types'

/** 注册传输监听器；若订阅期间连接已失效，立即释放返回的订阅。 */
export function subscribeToTransport(
  transport: TextTransport,
  listener: TransportListener,
  isCurrent: () => boolean,
  onReleaseError: (error: unknown) => void,
): (() => void) | undefined {
  const unsubscribe = transport.subscribe(listener)
  function release() {
    try {
      unsubscribe()
    } catch (error) {
      onReleaseError(error)
    }
  }
  if (isCurrent()) return release
  release()
}
