import { array, invalid, record } from './decode'
import { method } from './method'

// 只有显式声明并校验的字段才能进入公开结果。
const fields = Object.freeze({
  pairingMode(value: unknown): 'approval' | 'code' {
    return value === 'approval' || value === 'code' ? value : invalid()
  },
})
const maxKeys = 32

/** Desktop 可在认证前公开的字段及其类型。 */
export type DesktopInfo = {
  [K in keyof typeof fields]: ReturnType<(typeof fields)[K]>
}

/** 可查询的 Desktop 公开字段名。 */
export type DesktopInfoKey = keyof DesktopInfo

export function isDesktopInfoKey(key: string): key is DesktopInfoKey {
  return Object.hasOwn(fields, key)
}

function infoParams(value: unknown) {
  const { keys } = record(value)
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > maxKeys) {
    return invalid()
  }
  const parsed = array(keys, (key: unknown) => {
    if (typeof key !== 'string' || !/^[a-z][a-zA-Z0-9]{0,63}$/u.test(key)) {
      return invalid()
    }
    return key
  })
  return new Set(parsed).size === parsed.length ? { keys: parsed } : invalid()
}

function infoResult(value: unknown): Partial<DesktopInfo> {
  const entries = Object.entries(record(value))
  if (entries.length > maxKeys) {
    return invalid()
  }
  return Object.fromEntries(
    entries.flatMap(([key, field]) =>
      isDesktopInfoKey(key) ? [[key, fields[key](field)] as const] : [],
    ),
  )
}

/** 握手后、认证前可按键查询的 Desktop 公开信息扩展。 */
export const desktopInfoContract = Object.freeze({
  events: Object.freeze({}),
  id: 'desktop-info',
  methods: Object.freeze({
    'desktop-info.get': method(infoParams, infoResult, 'negotiated'),
  }),
  version: 1,
})
