import { empty, integer, invalid, record, text } from '../decode.js'
import { decodeServiceLimits } from '../limits.js'
import { defineProcedure } from '../procedure.js'

/** 解码服务身份及其协议版本。 */
function service(value: unknown) {
  const entry = record(value)
  return {
    limits: decodeServiceLimits(entry.limits),
    name: text(entry.name, 1),
    protocol: integer(entry.protocol, 1),
    version: text(entry.version, 1),
  }
}

/** 解码相应会话的信任标识。 */
function authentication(value: unknown) {
  return { trustId: text(record(value).trustId, 1, 128) }
}

/** 不允许出现在账户标签中的字符：控制字符、行段分隔符，以及会改变显示方向的双向控制符。 */
const forbiddenLabelCharacters =
  /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u

/** 解码供桌面端审批界面展示的账户标签。 */
function account(value: unknown): string {
  const label = text(value, 0, 256).trim()
  if (forbiddenLabelCharacters.test(label)) {
    invalid()
  }

  return text(label, 0, 128)
}

export const hello = defineProcedure(
  'hello',
  'handshake',
  (value) => {
    return { protocol: integer(record(value).protocol, 1) }
  },
  service,
)

export const authenticate = defineProcedure(
  'authenticate',
  'negotiated',
  (value) => {
    return { token: text(record(value).token, 1, 256) }
  },
  authentication,
)

export const pair = defineProcedure(
  'pair',
  'negotiated',
  (value) => {
    const entry = record(value)
    return {
      account: account(entry.account),
      code: text(entry.code, 0, 32).replace(/\s/g, ''),
    }
  },
  (value) => {
    return {
      ...authentication(value),
      token: text(record(value).token, 1, 256),
    }
  },
)

export const ping = defineProcedure('ping', 'authenticated', empty, (value) => {
  return { time: integer(record(value).time) }
})

export const status = defineProcedure(
  'status',
  'authenticated',
  empty,
  (value) => {
    const heartbeat = record(value).lastHeartbeat
    return {
      ...service(value),
      lastHeartbeat: heartbeat === null ? null : integer(heartbeat),
    }
  },
)
