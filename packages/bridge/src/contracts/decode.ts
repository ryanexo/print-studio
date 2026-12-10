import { ProtocolError } from '@printstack/protocol'

/**
 * 在读取未知值的字段前检查它是否为对象，不校验字段类型或可序列化性。
 *
 * @param value - 待检查的值。
 * @returns 值为对象且不是 `null` 或数组时返回 `true`。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function invalid(message?: string): never {
  throw new ProtocolError('INVALID_PARAMS', message)
}

export function record(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : invalid()
}

export function text(value: unknown, min = 0, max = Infinity): string {
  return typeof value === 'string' && value.length >= min && value.length <= max
    ? value
    : invalid()
}

export function integer(
  value: unknown,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : invalid()
}

export function array<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) {
    return invalid()
  }
  const parsed: T[] = []
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.hasOwn(value, index)) {
      invalid()
    }
    parsed.push(parse(value[index]))
  }
  return parsed
}

export function empty(value: unknown): Record<string, never> {
  return Object.keys(record(value)).length === 0 ? {} : invalid()
}

export function nonBlank(value: unknown, max: number): string {
  const result = text(value, 1, max)
  return result.trim() ? result : invalid()
}
