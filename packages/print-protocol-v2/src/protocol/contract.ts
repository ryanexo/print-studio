import { isRecord } from './decode.js'

/** 消息校验器，返回可用于处理或交付的数据；非法时抛出异常。 */
export type Decoder<T = unknown> = (value: unknown) => T

/** 扩展方法的访问级别。 */
export type MethodAccess = 'authenticated' | 'negotiated'

/** 方法的线上数据与访问契约。 */
export interface MethodContract<P = unknown, R = unknown> {
  access: MethodAccess
  params: Decoder<P>
  result: Decoder<R>
}

/** 事件的线上数据与访问契约。 */
export interface EventContract<P = unknown> {
  access: MethodAccess
  params: Decoder<P>
}

/** 双方注册的可选扩展；名称空间必须与 id 一致。 */
export interface ExtensionContract {
  events: Readonly<Record<string, EventContract>>
  id: string
  methods: Readonly<Record<string, MethodContract>>
  version: number
}

/** 验证扩展定义，防止占用核心名称或覆盖其他扩展。 */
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

/** 不转换数据的校验器，供自定义契约显式选择。 */
export const unknownValue: Decoder = (value) => value
