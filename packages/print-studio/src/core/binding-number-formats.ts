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

/** 数值显示规则。小数位为 0–20；最多位数为 null 时不舍入。 */
export interface DecimalDisplayOptions {
  maxFractionDigits: null | number
  minFractionDigits: number
  useGrouping: boolean
}

const decimalDisplayPresets = {
  accounting: { symbol: true, useGrouping: true },
  currency: { symbol: true, useGrouping: true },
  number: { symbol: false, useGrouping: false },
  percentage: { symbol: false, useGrouping: false },
  thousand: { symbol: false, useGrouping: true },
}

export type DecimalDisplayFormat = keyof typeof decimalDisplayPresets

/** 判断格式是否使用小数位与千分位规则。 */
export function isDecimalDisplayFormat(
  name: string,
): name is DecimalDisplayFormat {
  return Object.hasOwn(decimalDisplayPresets, name)
}

/** 用格式预设补全小数位和分组设置。 */
export function resolveDecimalDisplay(
  name: DecimalDisplayFormat,
  options: Partial<DecimalDisplayOptions> = {},
): DecimalDisplayOptions {
  const max = options.maxFractionDigits
  const maxFractionDigits =
    max === null || (max === undefined && name === 'thousand')
      ? null
      : resolveDigits(String(max ?? ''), 2)
  const minFractionDigits = resolveDigits(
    String(options.minFractionDigits ?? ''),
    maxFractionDigits ?? 0,
  )
  return {
    maxFractionDigits,
    minFractionDigits: Math.min(
      minFractionDigits,
      maxFractionDigits ?? MAX_DECIMAL_DIGITS,
    ),
    useGrouping: options.useGrouping ?? decimalDisplayPresets[name].useGrouping,
  }
}

/** 读取绑定表达式中的小数位及千分位参数。 */
export function parseDecimalDisplayArgs(
  name: DecimalDisplayFormat,
  args: string[],
): DecimalDisplayOptions {
  const [max, min, grouping] = args.slice(
    decimalDisplayPresets[name].symbol ? 1 : 0,
  )
  let maxFractionDigits: null | number | undefined
  if (max === 'all') {
    maxFractionDigits = null
  } else if (max) {
    maxFractionDigits = resolveDigits(max, 2)
  }
  return resolveDecimalDisplay(name, {
    maxFractionDigits,
    minFractionDigits: min ? resolveDigits(min, 0) : undefined,
    useGrouping:
      grouping === 'true' || grouping === 'false'
        ? grouping === 'true'
        : undefined,
  })
}

/** 生成显示参数；仅在覆盖预设时写入分组和最少位数。 */
export function createDecimalDisplayArgs(
  name: DecimalDisplayFormat,
  options: Partial<DecimalDisplayOptions>,
  symbol = '¥',
): string[] {
  const preset = decimalDisplayPresets[name]
  const { maxFractionDigits, minFractionDigits, useGrouping } =
    resolveDecimalDisplay(name, options)
  const args = preset.symbol ? [symbol] : []
  args.push(maxFractionDigits === null ? 'all' : String(maxFractionDigits))
  const min =
    minFractionDigits === (maxFractionDigits ?? 0)
      ? ''
      : String(minFractionDigits)
  if (min || useGrouping !== preset.useGrouping) {
    args.push(min)
  }
  if (useGrouping !== preset.useGrouping) {
    args.push(String(useGrouping))
  }
  return args
}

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

/** 先按最大位数舍入，再补足最少位数、分组并添加格式专属标记。 */
export function formatDecimalDisplay(
  value: unknown,
  name: DecimalDisplayFormat,
  options: DecimalDisplayOptions,
  symbol = '¥',
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  const decimal = parseDecimalValue(value, DisplayDecimal)
  if (!decimal) {
    return String(value ?? '')
  }
  const scaled = name === 'percentage' ? scalePercentage(decimal) : decimal
  if (!scaled.isFinite()) {
    return String(value ?? '')
  }
  const { maxFractionDigits, minFractionDigits, useGrouping } = options
  const rounded =
    maxFractionDigits === null
      ? scaled
      : scaled.toDecimalPlaces(maxFractionDigits, rounding)
  const magnitude = rounded.abs()
  const text =
    magnitude.e > 308 || magnitude.e < -308
      ? magnitude.toString()
      : magnitude.toFixed(
          Math.max(minFractionDigits, magnitude.decimalPlaces()),
        )
  const digits = useGrouping ? groupThousands(text) : text
  const signed =
    rounded.isNegative() && !rounded.isZero() ? `-${digits}` : digits
  const prefix = symbol || '¥'
  switch (name) {
    case 'accounting': {
      if (rounded.isZero()) {
        return `${prefix} -`
      }
      return `${prefix} ${rounded.isNegative() ? `(${digits})` : digits}`
    }
    case 'currency':
      return prefix + signed
    case 'percentage':
      return `${signed}%`
    default:
      return signed
  }
}

/** 将小数点右移两位，保留输入的全部有效数字。 */
function scalePercentage(decimal: Decimal): Decimal {
  const precision = decimal.precision()
  if (precision <= DisplayDecimal.precision) {
    return decimal.times(100)
  }
  const ExactDecimal = DisplayDecimal.clone({ precision })
  return new ExactDecimal(decimal).times(100)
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
