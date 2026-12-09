import type {
  Decoder,
  MemberAccess,
  MethodContract,
  PayloadCodec,
} from '@printstack/protocol'

import { jsonPayload } from '@printstack/protocol'

export function method<P, R>(
  params: Decoder<P> | PayloadCodec<P>,
  result: Decoder<R>,
  access: MemberAccess = 'authenticated',
): MethodContract<P, R> {
  return Object.freeze({
    access,
    params:
      typeof params === 'function'
        ? jsonPayload(params)
        : Object.freeze(params),
    result: jsonPayload(result),
  })
}

export type MethodParams<M extends MethodContract> = ReturnType<
  M['params']['decode']
>
export type MethodResult<M extends MethodContract> = ReturnType<
  M['result']['decode']
>
