import { isRecord } from './decode'

/**
 * 消息校验器：把线上解码后的值转换为可用于处理或交付的数据。
 *
 * 扩展的接收端解码后将返回值交付给调用方、处理器或监听器；
 * 校验失败时抛出异常，由调用边界归一化。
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
 * 发送端将运行时值编码为 JSON 值，接收端将线上值解码为运行时值。
 *
 * @example
 * ```ts
 * const numericId: PayloadCodec<number> = {
 *   decode: (value) => {
 *     if (typeof value !== 'string' || !/^\d{1,10}$/.test(value)) throw new RangeError('Expected an ID string')
 *     return Number(value)
 *   },
 *   encode: (value) => {
 *     if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 9999999999) throw new RangeError('Expected a numeric ID')
 *     return String(value)
 *   },
 * }
 * ```
 */
export interface PayloadCodec<T = unknown> {
  /** 校验并转换收到的线上值。 */
  readonly decode: Decoder<T>
  /** 校验运行时值并编码为可序列化数据。 */
  readonly encode: (value: unknown) => unknown
}

/**
 * 为线上与运行时使用相同 JSON 形状的负载复用校验函数。
 * 有方向性转换时应声明独立的 `encode` 和 `decode`。
 *
 * @example
 * ```ts
 * const params = jsonPayload(identityDecoder)
 * ```
 */
export function jsonPayload<T>(validate: Decoder<T>): PayloadCodec<T> {
  return Object.freeze({ decode: validate, encode: validate })
}

/**
 * 扩展方法与事件的访问级别。
 *
 * - `authenticated`：需要会话已完成认证，未认证调用返回 `AUTHENTICATION_REQUIRED`。
 * - `negotiated`：仅需在握手中协商成功，不要求认证。
 */
export type MemberAccess = 'authenticated' | 'negotiated'

/** 方法的线上数据与访问契约。 */
export interface MethodContract<P = unknown, R = unknown> {
  /** 访问级别；见 {@link MemberAccess}。 */
  readonly access: MemberAccess
  /** 从客户端到服务端的参数编解码。 */
  readonly params: PayloadCodec<P>
  /** 从服务端到客户端的结果编解码。 */
  readonly result: PayloadCodec<R>
}

/** 事件的线上数据与访问契约。 */
export interface EventContract<P = unknown> {
  /** 访问级别；见 {@link MemberAccess}。 */
  readonly access: MemberAccess
  /** 从服务端到客户端的事件参数编解码。 */
  readonly params: PayloadCodec<P>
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
 *     'demo.echo': { access: 'authenticated', params: jsonPayload(identityDecoder), result: jsonPayload(identityDecoder) },
 *   },
 *   events: {
 *     'demo.changed': { access: 'authenticated', params: jsonPayload(identityDecoder) },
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
 * validateExtensionContract(contract)
 * server.registerExtension(contract, handlers)
 * ```
 */
export function validateExtensionContract(contract: ExtensionContract): void {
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
      !isPayloadCodec(method.params) ||
      !isPayloadCodec(method.result)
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
      !isPayloadCodec(event.params)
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
 *     'demo.echo': { access: 'negotiated', params: jsonPayload(identityDecoder), result: jsonPayload(identityDecoder) },
 *   },
 *   events: {},
 * }
 * ```
 */
export const identityDecoder: Decoder = (value) => value

function isPayloadCodec(value: unknown): value is PayloadCodec {
  return (
    isRecord(value) &&
    typeof value.decode === 'function' &&
    typeof value.encode === 'function'
  )
}
