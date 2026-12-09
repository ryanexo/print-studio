import type { Client, ExtensionContract } from '@printstack/protocol'

import { createWebSocketOpener, ProtocolError } from '@printstack/protocol'

import type { DesktopInfo, DesktopInfoKey } from '../contracts'
import type { PrintClientOptions, PrintClientTestOptions } from './types'

import { desktopInfoContract, printClientContract } from '../contracts'
import { integer } from '../contracts/decode'
import { failure, PrintClientError } from './error'
import { createProtocolClient, wrapOpener } from './protocol-client'

type QueryConnection = Pick<Client, 'extensionVersions' | 'request'>
/** 只有打开临时连接的一方负责关闭它，读取器无法操作连接生命周期。 */
async function withTemporaryConnection<T>(
  options: PrintClientOptions & { url: string },
  extensions: readonly ExtensionContract[],
  signal: AbortSignal,
  timeoutMs: number,
  read: (connection: QueryConnection) => Promise<T> | T,
): Promise<T> {
  const client = createProtocolClient({
    connectTimeoutMs: timeoutMs,
    extensions,
    maxSendBufferBytes: options.maxSendBufferBytes,
    open: wrapOpener(
      options.open ?? createWebSocketOpener(options.url, { timeoutMs }),
    ),
    requestTimeoutMs: timeoutMs,
    timers: options.timers,
  })
  const close = () => client.close()
  signal.addEventListener('abort', close, { once: true })
  try {
    signal.throwIfAborted()
    await client.connect()
    signal.throwIfAborted()
    return await read(client)
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}

/** 公开查询不依赖授权或重连策略，只借用已经可用的请求接口。 */
export function createDesktopQueries(
  options: PrintClientOptions & { url: string },
  disposal: AbortSignal,
  current: () => Pick<Client, 'request'> | undefined,
) {
  async function query<T>(
    test: PrintClientTestOptions,
    run: (signal: AbortSignal, timeoutMs: number) => Promise<T>,
  ): Promise<T> {
    try {
      disposal.throwIfAborted()
      const signal = test.signal
        ? AbortSignal.any([disposal, test.signal])
        : disposal
      signal.throwIfAborted()
      const timeoutMs = integer(test.timeoutMs ?? 10_000, 1, 2 ** 31 - 1)
      const result = await run(signal, timeoutMs)
      signal.throwIfAborted()
      return result
    } catch (error) {
      if (disposal.aborted) {
        throw new PrintClientError('CLOSED', 'Print client is disposed')
      }
      if (test?.signal?.aborted) {
        throw new PrintClientError('REQUEST_CANCELLED', 'Query cancelled')
      }
      throw failure(error)
    }
  }

  return {
    getDesktopInfo<K extends DesktopInfoKey>(
      keys: readonly K[],
      test: PrintClientTestOptions = {},
    ): Promise<Partial<Pick<DesktopInfo, K>>> {
      return query(test, (signal, timeoutMs) => {
        const params = desktopInfoContract.methods[
          'desktop-info.get'
        ].params.decode({ keys })
        const read = async (
          connection: Pick<Client, 'request'>,
        ): Promise<Partial<DesktopInfo>> => {
          const info = await connection.request<Partial<DesktopInfo>>(
            'desktop-info.get',
            params,
            { signal, timeoutMs },
          )
          return Object.fromEntries(
            Object.entries(info).filter(([key]) => params.keys.includes(key)),
          )
        }
        const shared = current()
        return shared
          ? read(shared)
          : withTemporaryConnection(
              options,
              [desktopInfoContract],
              signal,
              timeoutMs,
              read,
            )
      })
    },
    test(test: PrintClientTestOptions = {}): Promise<void> {
      return query(test, (signal, timeoutMs) =>
        withTemporaryConnection(
          options,
          [printClientContract],
          signal,
          timeoutMs,
          (connection) => {
            if (
              connection.extensionVersions[printClientContract.id] !==
              printClientContract.version
            ) {
              throw new ProtocolError(
                'PROTOCOL_MISMATCH',
                'Desktop print extension was not negotiated',
              )
            }
          },
        ),
      )
    },
  }
}
