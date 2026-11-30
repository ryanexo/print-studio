import type { ExtensionContract } from './contract'
import type { HandshakeLimits } from './limits'

import { integer, isRecord, record } from './decode'
import { ProtocolError } from './errors'
import { MAX_EXTENSIONS } from './extensions'
import { decodeHandshakeLimits } from './limits'
import { PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from './version'

interface MemberNames<T = string> {
  readonly events: readonly T[]
  readonly methods: readonly T[]
}

interface ExtensionOffer<T = string, V = number> {
  readonly capabilities: MemberNames<T>
  readonly extensions: Readonly<Record<string, V>>
}

interface HandshakeResult extends ExtensionOffer<unknown, unknown> {
  heartbeat: { intervalMs: number; timeoutMs: number }
  limits: HandshakeLimits
  protocol: number
}

const MAX_OFFERED_NAMES_PER_KIND = 16384

/** 构造客户端线上能力提议。 */
export function createHandshakeOffer(
  contracts: Iterable<Readonly<ExtensionContract>>,
): ExtensionOffer & { protocol: readonly number[] } {
  const entries = [...contracts]
  return {
    capabilities: {
      events: entries.flatMap(({ events }) => Object.keys(events)),
      methods: entries.flatMap(({ methods }) => Object.keys(methods)),
    },
    extensions: Object.fromEntries(
      entries.map(({ id, version }) => [id, version]),
    ),
    protocol: SUPPORTED_PROTOCOL_VERSIONS,
  }
}

/** 解析握手请求；未识别的能力不参与协商。 */
export function decodeHandshakeOffer(
  value: unknown,
): ExtensionOffer<unknown, unknown> {
  if (
    !isRecord(value) ||
    !Array.isArray(value.protocol) ||
    !value.protocol.includes(PROTOCOL_VERSION) ||
    !isRecord(value.extensions)
  ) {
    throw new ProtocolError('PROTOCOL_MISMATCH')
  }
  const capabilities = isRecord(value.capabilities) ? value.capabilities : {}
  const offer = {
    capabilities: {
      events: Array.isArray(capabilities.events) ? capabilities.events : [],
      methods: Array.isArray(capabilities.methods) ? capabilities.methods : [],
    },
    extensions: value.extensions,
  }
  if (!isOfferWithinLimits(offer)) throw new ProtocolError('INVALID_PARAMS')
  return offer
}

/** 解析握手成功响应；在应用会话状态前校验全部核心字段。 */
export function decodeHandshakeResult(value: unknown): HandshakeResult {
  if (
    !isRecord(value) ||
    value.protocol !== PROTOCOL_VERSION ||
    !isRecord(value.extensions) ||
    !isRecord(value.capabilities) ||
    !Array.isArray(value.capabilities.events) ||
    !Array.isArray(value.capabilities.methods)
  ) {
    throw new ProtocolError('PROTOCOL_MISMATCH')
  }
  const offer = {
    capabilities: {
      events: value.capabilities.events,
      methods: value.capabilities.methods,
    },
    extensions: value.extensions,
  }
  try {
    if (!isOfferWithinLimits(offer))
      throw new RangeError('Too many offered capabilities')
    const heartbeat = record(value.heartbeat)
    return {
      ...offer,
      heartbeat: {
        intervalMs: integer(heartbeat.intervalMs, 1, 1073741823),
        timeoutMs: integer(heartbeat.timeoutMs, 1, 1073741823),
      },
      limits: decodeHandshakeLimits(value.limits),
      protocol: value.protocol,
    }
  } catch {
    throw new ProtocolError('INVALID_REQUEST', 'Invalid handshake result')
  }
}

/** 按匹配的扩展版本及双方声明求交集，不涉及会话授权。 */
export function negotiateExtensions(
  offer: ExtensionOffer<unknown, unknown>,
  lookup: (id: string) => Readonly<ExtensionContract> | undefined,
) {
  const matchedContracts = Object.entries(offer.extensions).flatMap(
    ([id, version]) => {
      const contract = lookup(id)
      return contract && contract.version === version ? [contract] : []
    },
  )
  const events = new Set(offer.capabilities.events)
  const methods = new Set(offer.capabilities.methods)
  return {
    events: new Map(
      matchedContracts.flatMap((contract) =>
        Object.entries(contract.events).filter(([name]) => events.has(name)),
      ),
    ),
    extensions: new Map(
      matchedContracts.map(({ id, version }) => [id, version]),
    ),
    methods: new Map(
      matchedContracts.flatMap((contract) =>
        Object.entries(contract.methods).filter(([name]) => methods.has(name)),
      ),
    ),
  }
}

/** 协商产生的会话能力；方法和事件直接关联冻结后的契约。 */
export type NegotiatedExtensions = ReturnType<typeof negotiateExtensions>

/** 解析核心认证请求；凭据内部结构由宿主解释。 */
export function decodeAuthenticationParams(value: unknown): {
  credentials: unknown
} {
  if (!isRecord(value) || !Object.hasOwn(value, 'credentials'))
    throw new ProtocolError('INVALID_PARAMS')
  return { credentials: value.credentials }
}

/** 校验宿主主体与线上主体的共同结构并返回独立快照。 */
export function decodePrincipal(value: unknown): { id: string; name?: string } {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    value.id.length < 1 ||
    value.id.length > 128 ||
    (value.name !== undefined && typeof value.name !== 'string')
  ) {
    throw new RangeError('Invalid principal')
  }
  return {
    id: value.id,
    ...(value.name === undefined ? {} : { name: value.name }),
  }
}

/** 解析核心认证成功响应。 */
export function decodeAuthenticationResult(value: unknown): {
  principal: ReturnType<typeof decodePrincipal>
} {
  try {
    return { principal: decodePrincipal(record(value).principal) }
  } catch {
    throw new ProtocolError('INVALID_REQUEST', 'Invalid authentication result')
  }
}

function isOfferWithinLimits(offer: ExtensionOffer<unknown, unknown>): boolean {
  return (
    Object.keys(offer.extensions).length <= MAX_EXTENSIONS &&
    offer.capabilities.events.length <= MAX_OFFERED_NAMES_PER_KIND &&
    offer.capabilities.methods.length <= MAX_OFFERED_NAMES_PER_KIND
  )
}
