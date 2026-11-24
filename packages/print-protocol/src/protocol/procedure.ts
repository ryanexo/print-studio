/** `handshake` 可在协商前调用，`negotiated` 要求已完成协议协商，`authenticated` 还要求已认证。 */
export type MethodAccess = 'authenticated' | 'handshake' | 'negotiated'

/**
 * RPC 方法的运行时契约。客户端和服务端使用同一契约校验参数和成功结果。
 *
 * @typeParam Name - 线上方法名。
 * @typeParam Access - 调用方法所需的会话阶段。
 * @typeParam Params - 解码后的请求参数。
 * @typeParam Result - 解码后的成功结果。
 */
export interface Procedure<
  Name extends string,
  Access extends MethodAccess,
  Params,
  Result,
> {
  /** 分派前检查的会话访问级别。 */
  readonly access: Access
  /** 放入请求信封的线上方法名。 */
  readonly name: Name
  /** 解码信封中的参数；不符合契约时抛出协议错误。 */
  readonly params: (value: unknown) => Params
  /** 解码成功响应的结果；不符合契约时抛出协议错误。 */
  readonly result: (value: unknown) => Result
}

/** 定义双方共用的类型化 RPC 方法。 */
export function defineProcedure<
  Name extends string,
  Access extends MethodAccess,
  Params,
  Result,
>(
  name: Name,
  access: Access,
  params: Procedure<Name, Access, Params, Result>['params'],
  result: Procedure<Name, Access, Params, Result>['result'],
): Procedure<Name, Access, Params, Result> {
  return Object.freeze({ access, name, params, result })
}
