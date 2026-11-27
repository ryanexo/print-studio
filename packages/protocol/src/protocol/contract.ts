import { isRecord } from './decode.ts'

/**
 * 消息校验器：把线上解码后的值转换为可用于处理或交付的数据。
 *
 * 校验器在协议边界执行：返回值即交付给处理器或监听器的数据；
 * 校验失败时抛出异常，由调用边界统一转换为协议参数错误。
 *
 * @example
 * ```ts
 * const decodePayload: Decoder<{ id: string }> = (value) => {
 *   if (typeof value !== 'object' || value === null || !('id' in value)) {
 *     throw new RangeError('Expected an object with id')
 *   }
 *   return value as { id: string }
 * }
 * ```
 */
export type Decoder<T = unknown> = (value: unknown) => T

/**
 * 扩展方法与事件的访问级别。
 *
 * - `authenticated`：需要会话已完成认证，未认证调用返回 `AUTHENTICATION_REQUIRED`。
 * - `negotiated`：仅需在握手中协商成功，不要求认证。
 */
export type MethodAccess = 'authenticated' | 'negotiated'

/** 方法的线上数据与访问契约。 */
export interface MethodContract<P = unknown, R = unknown> {
  /** 访问级别；见 {@link MethodAccess}。 */
  access: MethodAccess
  /** 参数校验器：接收线上参数原值，返回交付给处理器的数据。 */
  params: Decoder<P>
  /** 结果校验器：接收处理器返回值，返回发送给对端的线上结果。 */
  result: Decoder<R>
}

/** 事件的线上数据与访问契约。 */
export interface EventContract<P = unknown> {
  /** 访问级别；见 {@link MethodAccess}。 */
  access: MethodAccess
  /** 参数校验器：接收线上事件参数原值，返回交付给监听器的数据。 */
  params: Decoder<P>
}

/**
 * 双方注册的可选扩展契约。
 *
 * `id` 即名称空间：全部方法与事件名必须以 `id.` 为前缀，服务端与客户端
 * 注册相同契约，握手中按 `version` 协商。保留名称 `handshake`、`protocol`、
 * `session` 不可用作 `id`。
 *
 * @example
 * ```ts
 * const contract: ExtensionContract = {
 *   id: 'demo',
 *   version: 1,
 *   methods: {
 *     'demo.echo': { access: 'authenticated', params: unknownValue, result: unknownValue },
 *   },
 *   events: {
 *     'demo.changed': { access: 'authenticated', params: unknownValue },
 *   },
 * }
 * ```
 */
export interface ExtensionContract {
  /** 事件契约集合；键为带名称空间前缀的线上事件名。 */
  events: Readonly<Record<string, EventContract>>
  /** 扩展名称空间；成员名的 `id.` 前缀来源。 */
  id: string
  /** 方法契约集合；键为带名称空间前缀的线上方法名。 */
  methods: Readonly<Record<string, MethodContract>>
  /** 扩展版本；握手中双方版本一致才算协商成功。 */
  version: number
}

/**
 * 校验扩展契约的名称、版本与成员结构，防止占用核心名称或覆盖其他扩展。
 *
 * @param contract - 待校验的扩展契约。
 * @throws `RangeError`，当名称非法、占用核心名称、版本非法、成员过多或方法/事件契约结构非法时。
 * @example
 * ```ts
 * validateExtension(contract)
 * server.registerExtension(contract, handlers)
 * ```
 */
export function validateExtension(contract: ExtensionContract): void {
  if (
    !/^[a-z][a-z0-9-]{0,63}$/.test(contract.id) ||
    ['handshake', 'protocol', 'session'].includes(contract.id) ||
    !Number.isSafeInteger(contract.version) ||
    contract.version < 1 ||
    !isRecord(contract.methods) ||
    !isRecord(contract.events)
  ) {
    throw new RangeError('Invalid extension contract')
  }
  const prefix = `${contract.id}.`
  if (
    Object.keys(contract.methods).length > 256 ||
    Object.keys(contract.events).length > 256
  )
    throw new RangeError('Extension is too large')
  for (const [name, method] of Object.entries(contract.methods)) {
    if (
      !name.startsWith(prefix) ||
      name.length > 128 ||
      !/^[a-z][a-z0-9.-]*$/.test(name) ||
      !method ||
      !['authenticated', 'negotiated'].includes(method.access) ||
      typeof method.params !== 'function' ||
      typeof method.result !== 'function'
    )
      throw new RangeError(`Invalid method contract: ${name}`)
  }
  for (const [name, event] of Object.entries(contract.events)) {
    if (
      !name.startsWith(prefix) ||
      name.length > 128 ||
      !/^[a-z][a-z0-9.-]*$/.test(name) ||
      !event ||
      !['authenticated', 'negotiated'].includes(event.access) ||
      typeof event.params !== 'function'
    )
      throw new RangeError(`Invalid event contract: ${name}`)
  }
}

/**
 * 不转换数据的校验器：原样返回线上值，供明确选择不做结构校验的契约使用。
 *
 * @example
 * ```ts
 * const contract: ExtensionContract = {
 *   id: 'demo',
 *   version: 1,
 *   methods: {
 *     'demo.echo': { access: 'negotiated', params: unknownValue, result: unknownValue },
 *   },
 *   events: {},
 * }
 * ```
 */
export const unknownValue: Decoder = (value) => value
