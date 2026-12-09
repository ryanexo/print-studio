import { invalid, nonBlank, record } from './decode'
import { method } from './method'

export function isPairingCode(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{6}$/u.test(value)
}

function pairParams(value: unknown) {
  const data = record(value)
  const { code } = data
  const account = nonBlank(data.account, 128)
  if (/[\p{Cc}\p{Bidi_Control}]/u.test(account)) {
    invalid()
  }
  if (code !== undefined && !isPairingCode(code)) {
    invalid()
  }
  return { account, ...(code === undefined ? {} : { code }) }
}

/** 配对结果与会话认证凭据共用的校验器。 */
export function decodeCredential(value: unknown): { token: string } {
  return { token: nonBlank(record(value).token, 256) }
}

/** 桌面宿主授权扩展，独立于打印业务。 */
export const pairingContract = Object.freeze({
  events: Object.freeze({}),
  id: 'pairing',
  methods: Object.freeze({
    'pairing.pair': method(pairParams, decodeCredential, 'negotiated'),
  }),
  version: 1,
})
