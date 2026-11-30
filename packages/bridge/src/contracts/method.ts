import type {
  Decoder,
  MemberAccess,
  MethodContract,
} from '@printstack/protocol'

import { jsonPayload } from '@printstack/protocol'

export function method<P, R>(
  params: Decoder<P>,
  result: Decoder<R>,
  access: MemberAccess = 'authenticated',
): MethodContract<P, R> {
  return Object.freeze({
    access,
    params: Object.freeze(jsonPayload(params)),
    result: Object.freeze(jsonPayload(result)),
  })
}

export type MethodParams<M extends MethodContract> = ReturnType<
  M['params']['decode']
>
export type MethodResult<M extends MethodContract> = ReturnType<
  M['result']['decode']
>
