import { createWebSocketOpener, ProtocolError } from '@printstack/protocol'

import type { PrintClientOptions, PrintClientTestOptions } from './types'

import { printClientContract } from '../contracts'
import { PrintClientError } from './error'
import { createProtocolClient, wrapOpener } from './protocol-client'

/** 握手协商打印扩展，不使用正式会话的认证、凭据或重连状态。 */
export async function testPrintConnection(
  options: PrintClientOptions & { url: string },
  disposal: AbortSignal,
  test: PrintClientTestOptions,
): Promise<void> {
  const timeoutMs = test.timeoutMs ?? 10_000
  const signal = test.signal
    ? AbortSignal.any([disposal, test.signal])
    : disposal
  const protocol = createProtocolClient({
    connectTimeoutMs: timeoutMs,
    extensions: [printClientContract],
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
    if (
      protocol.extensionVersions[printClientContract.id] !==
      printClientContract.version
    ) {
      throw new ProtocolError(
        'PROTOCOL_MISMATCH',
        'Desktop print extension was not negotiated',
      )
    }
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
