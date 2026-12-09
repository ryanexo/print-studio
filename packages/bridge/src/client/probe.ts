import type { Client, ExtensionContract } from '@printstack/protocol'

import { createWebSocketOpener, ProtocolError } from '@printstack/protocol'

import type { DesktopInfo, DesktopInfoKey } from '../contracts'
import type { PrintClientOptions, PrintClientTestOptions } from './types'

import { desktopInfoContract, printClientContract } from '../contracts'
import { PrintClientError } from './error'
import { createProtocolClient, wrapOpener } from './protocol-client'

async function withProbe<T>(
  options: PrintClientOptions & { url: string },
  disposal: AbortSignal,
  test: PrintClientTestOptions,
  extensions: readonly ExtensionContract[],
  read: (protocol: Client, signal: AbortSignal) => Promise<T> | T,
): Promise<T> {
  const timeoutMs = test.timeoutMs ?? 10_000
  const signal = test.signal
    ? AbortSignal.any([disposal, test.signal])
    : disposal
  const protocol = createProtocolClient({
    connectTimeoutMs: timeoutMs,
    extensions,
    maxSendBufferBytes: options.maxSendBufferBytes,
    open: wrapOpener(
      options.open ?? createWebSocketOpener(options.url, { timeoutMs }),
    ),
    requestTimeoutMs: timeoutMs,
    timers: options.timers,
  })
  const close = () => protocol.close()
  signal.addEventListener('abort', close, { once: true })
  try {
    signal.throwIfAborted()
    await protocol.connect()
    signal.throwIfAborted()
    const result = await read(protocol, signal)
    signal.throwIfAborted()
    return result
  } catch (error) {
    if (disposal.aborted) {
      throw new PrintClientError('CLOSED', 'Print client is disposed')
    }
    if (signal.aborted) {
      throw new ProtocolError('REQUEST_CANCELLED')
    }
    throw error
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}

/** 握手协商打印扩展，不使用正式会话的认证、凭据或重连状态。 */
export function testPrintConnection(
  options: PrintClientOptions & { url: string },
  disposal: AbortSignal,
  test: PrintClientTestOptions,
): Promise<void> {
  return withProbe(
    options,
    disposal,
    test,
    [printClientContract],
    (protocol) => {
      if (
        protocol.extensionVersions[printClientContract.id] !==
        printClientContract.version
      ) {
        throw new ProtocolError(
          'PROTOCOL_MISMATCH',
          'Desktop print extension was not negotiated',
        )
      }
    },
  )
}

/** 通过一次性未认证连接查询所需的 Desktop 公开字段。 */
export function readDesktopInfo<K extends DesktopInfoKey>(
  options: PrintClientOptions & { url: string },
  disposal: AbortSignal,
  test: PrintClientTestOptions,
  keys: readonly K[],
): Promise<Partial<Pick<DesktopInfo, K>>> {
  const params = desktopInfoContract.methods['desktop-info.get'].params.decode({
    keys,
  })
  const requested = [...keys]
  return withProbe(
    options,
    disposal,
    test,
    [desktopInfoContract],
    async (protocol, signal) => {
      const info = await protocol.request<Partial<DesktopInfo>>(
        'desktop-info.get',
        params,
        { signal },
      )
      const selected: Partial<Pick<DesktopInfo, K>> = {}
      for (const key of requested) {
        if (Object.hasOwn(info, key)) {
          selected[key] = info[key]
        }
      }
      return selected
    },
  )
}
