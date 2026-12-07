import { Decimal } from 'decimal.js'

export const MAX_DECIMAL_DIGITS = 20
export const DEFAULT_DECIMAL_ROUNDING = Decimal.ROUND_HALF_UP

const DecimalValue = Decimal.clone({ rounding: DEFAULT_DECIMAL_ROUNDING })
const MAX_SUM_PRECISION = 10_000
const DECIMAL_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const GROUPED_DECIMAL_TEXT =
  /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d*)?(?:e[+-]?\d+)?$/i

/**
 * 将数值或十进制数值文本转换为有限值。
 * @param value - 待转换的值，文本可含首尾空白及千分位逗号。
 * @param DecimalType - 可选的十进制精度配置。
 * @returns 无法转换时返回 undefined。
 * @example parseDecimalValue('1,234.56')?.toString() // '1234.56'
 */
export function parseDecimalValue(
  value: unknown,
  DecimalType = DecimalValue,
): Decimal | undefined {
  if (typeof value === 'string') {
    const text = value.trim()
    const normalized = GROUPED_DECIMAL_TEXT.test(text)
      ? text.replaceAll(',', '')
      : text
    if (!DECIMAL_TEXT.test(normalized)) {
      return undefined
    }
    value = normalized
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    Decimal.isDecimal(value)
  ) {
    const decimal = new DecimalType(value)
    return decimal.isFinite() ? decimal : undefined
  }
}

/**
 * 对数值及数值文本求和，按输入位数保留有效数字，上限为 10,000 位。
 * @param values - 待求和的输入。
 * @returns 应用显示舍入前的总数。
 * @example sumDecimalValues(['0.1', '0.2']).toString() // '0.3'
 */
export function sumDecimalValues(values: Iterable<unknown>): Decimal {
  const decimals: Decimal[] = []
  let highestExponent = -Infinity
  let lowestExponent = Infinity

  for (const value of values) {
    const decimal = parseDecimalValue(value)
    if (!decimal || decimal.isZero()) {
      continue
    }
    decimals.push(decimal)
    highestExponent = Math.max(highestExponent, decimal.e)
    lowestExponent = Math.min(lowestExponent, decimal.e - decimal.sd() + 1)
  }
  if (decimals.length === 0) {
    return new DecimalValue(0)
  }

  const carryDigits = String(decimals.length).length
  const precision = Math.min(
    MAX_SUM_PRECISION,
    highestExponent - lowestExponent + 1 + carryDigits,
  )
  const SumDecimal = DecimalValue.clone({ precision })
  return decimals.reduce((total, decimal) => {
    return total.plus(decimal)
  }, new SumDecimal(0))
}
