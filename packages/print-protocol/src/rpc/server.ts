import type { Response } from '../protocol/envelope.js'
import type { MethodAccess, Procedure } from '../protocol/procedure.js'
import type { TransportClose } from './transport.js'

import { parseRequest, requestId } from '../protocol/envelope.js'
import { ProtocolError } from '../protocol/errors.js'

/** 各访问级别对应的会话上下文。 */
export type AccessContexts = Record<MethodAccess, unknown>

/** 在执行处理器前解析并校验该方法所需的会话上下文。 */
export type ResolveAccess<Contexts extends AccessContexts> = {
  [Access in MethodAccess]: () => Contexts[Access]
}

/** 已绑定方法定义并可由分派器执行的处理器。 */
export interface RpcHandler<
  Contexts extends AccessContexts,
  Name extends string = string,
> {
  invoke(params: unknown, access: ResolveAccess<Contexts>): Promise<unknown>
  readonly name: Name
}

/** 宿主处理器的返回值违反协议契约。 */
class InvalidHandlerResult extends Error {
  constructor(method: string, cause: unknown) {
    super(`Invalid result for ${method}`, { cause })
  }
}

/** 创建处理器绑定函数，处理器收到已解码参数以及授权后的上下文。 */
export function createHandlerBinder<Contexts extends AccessContexts>() {
  return function bind<
    Name extends string,
    Access extends MethodAccess,
    Params,
    Result,
  >(
    procedure: Procedure<Name, Access, Params, Result>,
    run: (
      params: NoInfer<Params>,
      context: Contexts[NoInfer<Access>],
    ) => NoInfer<Result> | Promise<NoInfer<Result>>,
  ): RpcHandler<Contexts, Name> {
    return {
      async invoke(params, access) {
        const context = access[procedure.access]()
        const result = await run(procedure.params(params), context)

        try {
          return procedure.result(result)
        } catch (cause) {
          throw new InvalidHandlerResult(procedure.name, cause)
        }
      },
      name: procedure.name,
    }
  }
}

/** 分派后的响应，或缺少可关联请求 ID 时的关闭原因。 */
export type DispatchResult = { close: TransportClose } | { response: Response }

/** 创建独立于传输和打印领域的 RPC 分派器。 */
export function createRpcDispatcher<Contexts extends AccessContexts>(
  handlers: Readonly<Record<string, RpcHandler<Contexts>>>,
  onError: (error: unknown) => void,
) {
  return async function dispatch(
    text: string,
    access: ResolveAccess<Contexts>,
  ): Promise<DispatchResult> {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return { close: { kind: 'protocol', message: 'Invalid request' } }
    }

    const id = requestId(value)
    if (!id) {
      return { close: { kind: 'protocol', message: 'Invalid request ID' } }
    }

    try {
      const { method, params } = parseRequest(value)
      if (!Object.hasOwn(handlers, method)) {
        throw new ProtocolError('METHOD_NOT_FOUND')
      }

      const result = await handlers[method].invoke(params, access)
      return { response: { id, ok: true, result } }
    } catch (error) {
      let failure: ProtocolError
      if (error instanceof ProtocolError) {
        failure = error
      } else {
        onError(error)
        failure = new ProtocolError('INTERNAL_ERROR')
      }

      return {
        response: {
          error: { code: failure.code, message: failure.message },
          id,
          ok: false,
        },
      }
    }
  }
}
