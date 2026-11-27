import { ProtocolError } from './errors.ts'

/**
 * 判断值是否为普通对象（非数组、非 null）。
 *
 * @param value - 待检查的已解码 JSON 值。
 * @returns 可按对象字段访问时为真。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 执行参数校验并把底层校验错误统一转换为 `INVALID_PARAMS`。
 *
 * @param fn - 校验逻辑。
 * @returns 校验结果。
 * @throws {@link ProtocolError}（`INVALID_PARAMS`），当校验失败时。
 */
export function validateParam<T>(fn: () => T): T {
  try {
    return fn()
  } catch (error) {
    if (error instanceof ProtocolError) {
      throw error
    }
    throw new ProtocolError(
      'INVALID_PARAMS',
      error instanceof Error ? error.message : 'Invalid parameters',
    )
  }
}

/**
 * 断言值为普通对象并返回该对象。
 *
 * @param value - 待校验的已解码 JSON 值。
 * @returns 可按字段访问的对象。
 * @throws 校验失败时抛出 `RangeError`，由调用方转换为协议错误。
 */
export function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new RangeError('Expected an object')
  }
  return value
}

/**
 * 校验正整数并返回原值。
 *
 * @param value - 待校验的值。
 * @param min - 允许的最小值（含）。
 * @param max - 允许的最大值（含），省略时不设上界。
 * @returns 校验通过的整数。
 * @throws 校验失败时抛出 `RangeError`，由调用方转换为协议错误。
 */
export function integer(value: unknown, min: number, max?: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    (max !== undefined && value > max)
  ) {
    throw new RangeError(`Expected integer in [${min}, ${max ?? '∞'}]`)
  }

  return value
}

/**
 * 校验可选正整数并返回归一化值。
 *
 * @param value - 待校验的值，`undefined` 视为缺失。
 * @param min - 允许的最小值（含）。
 * @param max - 允许的最大值（含），省略时不设上界。
 * @returns 提供时返回校验通过的整数，缺失时返回 `undefined`。
 * @throws 校验失败时抛出 `RangeError`。
 */
export function optionalInteger(
  value: unknown,
  min: number,
  max?: number,
): number | undefined {
  return value === undefined ? undefined : integer(value, min, max)
}

/**
 * 校验字符串长度并返回原值。
 *
 * @param value - 待校验的值。
 * @param min - 最小长度（含）。
 * @param max - 最大长度（含）。
 * @returns 校验通过的字符串。
 * @throws 校验失败时抛出 `RangeError`。
 */
export function stringOf(value: unknown, min: number, max: number): string {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new RangeError(`Expected string of length ${min}–${max}`)
  }

  return value
}

/**
 * 校验可选字符串长度并返回归一化值。
 *
 * @param value - 待校验的值，`undefined` 视为缺失。
 * @param min - 最小长度（含）。
 * @param max - 最大长度（含）。
 * @returns 提供时返回校验通过的字符串，缺失时返回 `undefined`。
 * @throws 校验失败时抛出 `RangeError`。
 */
export function optionalString(
  value: unknown,
  min: number,
  max: number,
): string | undefined {
  return value === undefined ? undefined : stringOf(value, min, max)
}

/**
 * 校验值属于给定的字面量集合。
 *
 * @param value - 待校验的值。
 * @param values - 允许的字面量集合。
 * @returns 校验通过的原值。
 * @throws 校验失败时抛出 `RangeError`。
 */
export function oneOf<T extends string>(
  value: unknown,
  values: readonly T[],
): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    throw new RangeError(`Expected one of: ${values.join(', ')}`)
  }

  return value as T
}

/**
 * 校验可选字面量字段并返回归一化值；`undefined` 视为缺失，返回默认值。
 *
 * @param value - 待校验的值，`undefined` 视为缺失。
 * @param values - 允许的字面量集合。
 * @param fallback - 缺失时使用的默认值。
 * @returns 校验通过的原值或默认值。
 * @throws 校验失败时抛出 `RangeError`，由调用方转换为协议错误。
 */
export function optionalOneOf<T extends string>(
  value: unknown,
  values: readonly T[],
  fallback: T,
): T {
  if (value === undefined) {
    return fallback
  }
  return oneOf(value, values)
}

/**
 * 计算标准 base64 字符串解码后的字节长度，不实际解码。
 *
 * @param data - 标准 base64 文本（不含 data URL 前缀）。
 * @returns 解码后的字节数；格式不合法时返回 `NaN`。
 */
export function base64ByteLength(data: string): number {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 !== 0) {
    return Number.NaN
  }
  const padding = countBase64Padding(data)
  return (data.length / 4) * 3 - padding
}

function countBase64Padding(data: string): number {
  if (data.endsWith('==')) {
    return 2
  }
  if (data.endsWith('=')) {
    return 1
  }
  return 0
}
