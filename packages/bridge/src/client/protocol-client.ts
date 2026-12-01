import type { TransportOpener } from '@printstack/protocol'

import { Client, ClientError, ProtocolError } from '@printstack/protocol'

import { PrintClientError } from './error'

/** 在传输边界识别建连失败，同时保留失败原因和原有 SDK 错误。 */
export function wrapOpener(open: TransportOpener): TransportOpener {
  return async (signal) => {
    try {
      return await open(signal)
    } catch (error) {
      if (
        error instanceof PrintClientError ||
        error instanceof ProtocolError ||
        error instanceof ClientError
      ) {
        throw error
      }
      throw new PrintClientError(
        'CONNECT_FAILED',
        error instanceof Error ? error.message : 'Unable to connect',
        undefined,
        error,
      )
    }
  }
}

/** 协议拥有数值约束；这里只转换构造时的参数错误。 */
export function createProtocolClient(
  options: ConstructorParameters<typeof Client>[0],
): Client {
  try {
    return new Client(options)
  } catch (error) {
    if (error instanceof RangeError) {
      throw new PrintClientError(
        'INVALID_PARAMS',
        error.message,
        undefined,
        error,
      )
    }
    throw error
  }
}
