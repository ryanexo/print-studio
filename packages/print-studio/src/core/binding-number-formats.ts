import { Decimal } from 'decimal.js'
import { format, isValidFormat } from 'numfmt'

import symbols from './chinese-number-symbols.json'
import {
  DEFAULT_DECIMAL_ROUNDING,
  MAX_DECIMAL_DIGITS,
  parseDecimalValue,
} from './decimal-value'

const DisplayDecimal = Decimal.clone({ precision: 330 })
const { groupUnits, lowercaseDigits, minus, radix, rmbUnits, uppercaseDigits } =
  symbols
const FRACTION_DENOMINATORS = [2, 4, 8, 16, 10, 100] as const

/** 分数预设的最大分母位数或固定分母。 */
export const fractionOptions = [
  '1',
  '2',
  '3',
  ...FRACTION_DENOMINATORS.map((value) => `/${value}`),
]

export function resolveDigits(
  raw: string | undefined,
  fallback: number,
): number {
  const digits = raw?.trim() ? Number(raw) : NaN
  return Number.isFinite(digits)
    ? Math.max(0, Math.min(MAX_DECIMAL_DIGITS, Math.trunc(digits)))
    : fallback
}

export function groupThousands(text: string): string {
  if (text.includes('e')) {
    return text
  }
  const [integer, fraction] = text.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction ? `${grouped}.${fraction}` : grouped
}

/** 百分比以输入值的 100 倍显示。 */
export function formatPercentage(
  value: unknown,
  [digits]: string[],
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  const decimal = parseDecimalValue(value, DisplayDecimal)
  if (!decimal || decimal.e > 308) {
    return String(value ?? '')
  }
  return `${decimal.times(100).toFixed(resolveDigits(digits, 2), rounding)}%`
}

/** 会计格式对负值使用括号，对零使用短横线。 */
export function formatAccounting(
  value: unknown,
  [symbol, digits]: string[],
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  const decimal = parseDecimalValue(value)
  if (!decimal || decimal.e > 308) {
    return String(value ?? '')
  }
  const places = resolveDigits(digits, 2)
  const rounded = decimal.toDecimalPlaces(places, rounding)
  const prefix = symbol || '¥'
  if (rounded.isZero()) {
    return `${prefix} -`
  }
  const amount = groupThousands(rounded.abs().toFixed(places))
  return `${prefix} ${rounded.isNegative() ? `(${amount})` : amount}`
}

/** 科学记数法以带符号、至少两位的指数显示。 */
export function formatScientific(
  value: unknown,
  [digits]: string[],
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  const decimal = parseDecimalValue(value)
  if (!decimal) {
    return String(value ?? '')
  }
  return decimal
    .toExponential(resolveDigits(digits, 2), rounding)
    .replace(/e([+-])(\d+)$/, (_, sign: string, exponent: string) => {
      return `E${sign}${exponent.padStart(2, '0')}`
    })
}

/** 显示最接近输入的带分数，或按指定固定分母显示。 */
export function formatFraction(value: unknown, [option]: string[]): string {
  const number = parseDecimalValue(value)?.toNumber()
  if (number === undefined || !Number.isFinite(number)) {
    return String(value ?? '')
  }
  const mode = fractionOptions.includes(option) ? option : '1'
  const denominator = mode.startsWith('/')
    ? mode.slice(1)
    : '?'.repeat(Number(mode))
  const numerator = mode.startsWith('/') ? '?' : denominator
  return format(`# ${numerator}/${denominator}`, number)
    .trim()
    .replace(/ +/g, ' ')
    .replace(/^- /, '-')
}

function spellInteger(integer: string, uppercase: boolean): string {
  const digits = uppercase ? uppercaseDigits : lowercaseDigits
  const units = uppercase ? symbols.uppercaseUnits : symbols.lowercaseUnits
  const groups = integer.replace(/\B(?=(\d{4})+(?!\d))/g, ' ').split(' ')
  let result = ''
  let skippedGroup = false
  for (const [index, group] of groups.entries()) {
    let pendingZero = skippedGroup
    let hasValue = false
    for (const [digitIndex, digit] of [...group].entries()) {
      if (digit === '0') {
        pendingZero = Boolean(result)
        continue
      }
      if (pendingZero) {
        result += digits[0]
        pendingZero = false
      }
      const place = group.length - digitIndex - 1
      if (uppercase || result || digit !== '1' || place !== 1) {
        result += digits[Number(digit)]
      }
      result += units[place]
      hasValue = true
    }
    if (hasValue) {
      result += groupUnits[groups.length - index - 1]
    }
    skippedGroup = !hasValue
  }
  return result || digits[0]
}

/** 中文数字支持小写和财务大写，逐位显示小数部分。 */
export function formatChineseNumber(value: unknown, [style]: string[]): string {
  const decimal = parseDecimalValue(value)
  if (
    !decimal ||
    decimal.e >= groupUnits.length * 4 ||
    decimal.dp() > MAX_DECIMAL_DIGITS
  ) {
    return String(value ?? '')
  }
  const [integer, fraction] = decimal.abs().toFixed().split('.')
  const uppercase = style === 'upper'
  const digits = uppercase ? uppercaseDigits : lowercaseDigits
  const sign = decimal.isNegative() && !decimal.isZero() ? minus : ''
  const text = spellInteger(integer, uppercase)
  return fraction
    ? `${sign}${text}${radix}${[...fraction].map((digit) => digits[Number(digit)]).join('')}`
    : sign + text
}

/** 人民币大写先按分舍入，再输出元、角、分。 */
export function formatRmbUppercase(
  value: unknown,
  _args: string[],
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  const decimal = parseDecimalValue(value)
  if (!decimal || decimal.e >= groupUnits.length * 4) {
    return String(value ?? '')
  }
  const rounded = decimal.toDecimalPlaces(2, rounding)
  if (rounded.e >= groupUnits.length * 4) {
    return String(value ?? '')
  }
  const [integer, fraction] = rounded.abs().toFixed(2).split('.')
  const [jiao, fen] = [...fraction].map(Number)
  const sign = rounded.isNegative() && !rounded.isZero() ? minus : ''
  const amount = `${sign}${spellInteger(integer, true)}${rmbUnits.yuan}`
  if (!jiao && !fen) {
    return `${amount}${rmbUnits.whole}`
  }
  const jiaoText = jiao ? `${uppercaseDigits[jiao]}${rmbUnits.jiao}` : ''
  const zero = !jiao && integer !== '0' ? uppercaseDigits[0] : ''
  return fen
    ? `${amount}${jiaoText}${zero}${uppercaseDigits[fen]}${rmbUnits.fen}`
    : amount + jiaoText
}

/** 校验能写入绑定表达式的 Excel 数值格式码。 */
export function isExcelPattern(value?: string): boolean {
  const pattern = normalizeExcelPattern(value)
  return !/[{}]/.test(pattern) && isValidFormat(pattern)
}

function normalizeExcelPattern(pattern: string | undefined): string {
  return pattern?.trim() || 'General'
}

/** 按 Excel 自定义格式码生成文本，不应用单元格样式。 */
export function formatExcelNumber(value: unknown, [pattern]: string[]): string {
  const number = parseDecimalValue(value)?.toNumber()
  if (number === undefined || !Number.isFinite(number)) {
    return String(value ?? '')
  }
  return format(normalizeExcelPattern(pattern), number, {
    dateErrorNumber: false,
    dateSpanLarge: false,
    locale: 'en-US',
  })
}
