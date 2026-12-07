/**
 * 数据上下文（Data Context）：绑定表达式的解析与求值。
 *
 * - 路径解析：`data.orderNo`、`items[0].name`、相对字段 `quantity`、`$index`、`$rowNumber`
 *   （解析顺序：特殊行变量 → 循环栈由内向外 → 根数据）
 * - 内嵌表达式：字符串中的 `{{ 路径 | 格式:参数 }}`
 * - 格式化器：数值、日期和文本显示格式
 * - 节点解析：结构化绑定（表格 rows ← 数组）+ 字符串属性模板替换
 *
 * 纯函数，不依赖 Vue / DOM；展开与渲染管线（document-expand、解析器）共用。
 */

import { Decimal } from 'decimal.js'

import type { ElementRegistry } from './element-registry'
import type { ElementNode } from './types'

import { trans } from '../locales/runtime'
import {
  formatAccounting,
  formatChineseNumber,
  formatExcelNumber,
  formatFraction,
  formatPercentage,
  formatRmbUppercase,
  formatScientific,
  groupThousands,
  isExcelPattern,
  resolveDigits,
} from './binding-number-formats'
import { DEFAULT_DECIMAL_ROUNDING } from './decimal-value'
import { resolveElementRegistry } from './element-registry'
import { elementFailureWarning } from './render/element-warning'
/**
 * 循环上下文帧：循环区块展开时为每个副本注入当前数组元素。
 *
 * - `item`：当前数组元素，相对绑定路径在其上取值。
 * - `index`：当前数组索引（从 0 开始）。
 */
export interface LoopFrame {
  /** 绑定的数组路径（如 'items'），便于诊断 */
  collectionPath: string
  /** 当前数组元素的索引（从 0 开始）。 */
  index: number
  /** 当前数组元素，相对绑定路径在其上取值。 */
  item: unknown
}

/** 数据上下文：绑定表达式求值的环境。 */
export interface DataContext {
  /** 延迟求值钩子：对指定路径返回占位字符串时，表达式延后到后续阶段再求值（如文档变量）。 */
  deferExpression?: (path: string, raw: string) => string | undefined
  /** 元素注册表：供结构化绑定与尺寸测量查找元素定义；缺省回退全局注册表。 */
  elements?: ElementRegistry
  /** 循环帧栈，索引大者为内层 */
  loops: LoopFrame[]
  /** 打印输入根数据（renderPrintTemplate 的 input） */
  root: Record<string, unknown>
}

/**
 * 以打印输入根数据创建数据上下文。
 *
 * @example
 * ```ts
 * const context = createDataContext(buildSampleInput(document))
 * resolvePath(context, 'customer.name')
 * ```
 */
export function createDataContext(root: Record<string, unknown>): DataContext {
  return { loops: [], root }
}

/** 派生子上下文：循环区块为每个副本注入当前 item */
export function createChildContext(
  parent: DataContext,
  frame: LoopFrame,
): DataContext {
  return { ...parent, loops: [...parent.loops, frame] }
}

/** 判断值是否为普通对象：原型为 `Object.prototype` 或 `null`（兼容跨 realm 传入的 JSON 对象）。 */
export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype === null || prototype === Object.prototype) {
    return true
  }
  // 跨 realm 对象（如独立打印预览在 iframe 里 JSON.parse 后传入宿主的数据）
  // 的原型是对方 realm 的 Object.prototype，其原型为 null；其余原型链两层到顶的
  // 对象按标签排除类实例等宿主对象，避免误判。
  return (
    Object.getPrototypeOf(prototype) === null &&
    Object.prototype.toString.call(value) === '[object Object]'
  )
}

/* ------------------------------------------------------------------ */
/* 路径解析                                                            */
/* ------------------------------------------------------------------ */

/** 把 'items[0].name' 拆为 ['items', '0', 'name'] */
export function splitPath(path: string): string[] {
  const segments: string[] = []
  const pattern = /([^[.\]]+)|\[(\d+)\]/g
  let match: null | RegExpExecArray
  while ((match = pattern.exec(path)) !== null) {
    segments.push(match[1] ?? match[2])
  }
  return segments
}

/**
 * 解析绑定路径：
 * 1. `$index` → 最内层循环的当前索引（从 0 开始）
 * 2. `$rowNumber` → 最内层循环的显示序号（从 1 开始）
 * 3. 首段在循环帧 item 上（由内向外查找）→ 相对当前行取值
 * 4. 否则回退根数据（input 顶层键）
 */
export function resolvePath(context: DataContext, path: string): unknown {
  const trimmed = path.trim()
  if (!trimmed) {
    return undefined
  }
  if (trimmed === '$index') {
    return context.loops[context.loops.length - 1]?.index
  }
  if (trimmed === '$rowNumber') {
    const index = context.loops[context.loops.length - 1]?.index
    return index === undefined ? undefined : index + 1
  }
  const segments = splitPath(trimmed)
  if (segments.length === 0) {
    return undefined
  }
  const head = segments[0]
  let value: unknown
  for (let i = context.loops.length - 1; i >= 0; i--) {
    const item = context.loops[i].item
    if (isPlainObject(item) && head in item) {
      value = item[head]
      break
    }
  }
  if (value === undefined) {
    value = context.root[head]
  }
  for (let i = 1; i < segments.length; i++) {
    if (value == null) {
      return undefined
    }
    value = (value as Record<string, unknown>)[segments[i]]
  }
  return value
}

/* ------------------------------------------------------------------ */
/* 格式化器                                                            */
/* ------------------------------------------------------------------ */

type Formatter = (
  value: unknown,
  args: string[],
  rounding?: Decimal.Rounding,
) => string

const SINGLE_PATTERN_FORMATTERS = new Set(['date', 'excel'])

const FORMATTERS: Record<string, Formatter> = {
  accounting: formatAccounting,
  chineseNumber: formatChineseNumber,
  currency: (value, args, rounding) => {
    const num = resolveFormatNumber(value)
    if (num === undefined) {
      return String(value ?? '')
    }
    const symbol = args[0] !== undefined && args[0] !== '' ? args[0] : '¥'
    const digits = resolveDigits(args[1], 2)
    if (Decimal.isDecimal(num)) {
      const rounded = num.toDecimalPlaces(
        digits,
        rounding ?? DEFAULT_DECIMAL_ROUNDING,
      )
      const text =
        rounding === undefined
          ? rounded.toString()
          : formatFixedDecimal(rounded, digits)
      return symbol + groupThousands(text)
    }
    return symbol + FORMATTERS.thousand(num.toFixed(digits), [])
  },
  date: (value, args) => formatDate(value, args[0] ?? 'yyyy-MM-dd'),
  excel: formatExcelNumber,
  fraction: formatFraction,
  lower: (value) => String(value ?? '').toLowerCase(),
  number: (value, args, rounding) => {
    const num = resolveFormatNumber(value)
    if (num === undefined) {
      return String(value ?? '')
    }
    return formatFixedNumber(num, resolveDigits(args[0], 2), rounding)
  },
  percentage: formatPercentage,
  rmbUppercase: formatRmbUppercase,
  scientific: formatScientific,
  thousand: (value, args, rounding) => {
    const num = resolveFormatNumber(value)
    if (num === undefined) {
      return String(value ?? '')
    }
    const digits =
      args[0] !== undefined && args[0] !== '' ? resolveDigits(args[0], -1) : -1
    const fixed =
      digits >= 0 ? formatFixedNumber(num, digits, rounding) : String(num)
    return groupThousands(fixed)
  },
  upper: (value) => String(value ?? '').toUpperCase(),
}

function resolveFormatNumber(value: unknown): Decimal | number | undefined {
  if (Decimal.isDecimal(value)) {
    return value.isFinite() ? value : undefined
  }
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function formatFixedNumber(
  value: Decimal | number,
  digits: number,
  rounding: Decimal.Rounding = DEFAULT_DECIMAL_ROUNDING,
): string {
  if (Decimal.isDecimal(value)) {
    return formatFixedDecimal(value.toDecimalPlaces(digits, rounding), digits)
  }
  return value.toFixed(digits)
}

function formatFixedDecimal(value: Decimal, digits: number): string {
  return value.e > 308 ? value.toString() : value.toFixed(digits)
}

/**
 * 按名称应用绑定格式化器。
 * @param value - 待格式化的值。
 * @param formatter - 格式化器名称，未知名称按原值转为字符串。
 * @param args - 格式化器的位置参数。
 * @param rounding - Decimal 的舍入模式。指定时，货币格式也补足小数位。
 * @example formatValue(1234.5, 'thousand', ['2']) // '1,234.50'
 */
export function formatValue(
  value: unknown,
  formatter: string,
  args: string[] = [],
  rounding?: Decimal.Rounding,
): string {
  if (
    !Object.hasOwn(FORMATTERS, formatter) ||
    !isFormatterArgsValid(formatter, args)
  ) {
    return String(value ?? '')
  }
  return FORMATTERS[formatter](value, args, rounding)
}

function isFormatterArgsValid(formatter: string, args: string[]): boolean {
  return formatter !== 'excel' || isExcelPattern(args[0])
}

/**
 * 绑定值 → Date。date-only（yyyy-MM-dd）与无时区日期时间按**本地时区**解析：
 * ECMAScript 会把 ISO date-only 当 UTC，再取本地 get*() 时 UTC 以西时区日期倒退一天。
 * 另支持毫秒时间戳（number）与带时区后缀的原生解析。
 */
function parseBindingDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value)
  }
  const text = String(value ?? '').trim()
  if (text === '') {
    return null
  }
  const dateOnly = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text)
  if (dateOnly) {
    return new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3]),
    )
  }
  const dateTime =
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(
      text,
    )
  if (dateTime) {
    return new Date(
      Number(dateTime[1]),
      Number(dateTime[2]) - 1,
      Number(dateTime[3]),
      Number(dateTime[4]),
      Number(dateTime[5]),
      dateTime[6] ? Number(dateTime[6]) : 0,
    )
  }
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/** 按模式（yyyy / MM / dd / HH / mm / ss）格式化日期值；无法解析时原样返回字符串。 */
function formatDate(value: unknown, pattern: string): string {
  const date = parseBindingDate(value)
  if (!date) {
    return String(value ?? '')
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return pattern
    .replaceAll('yyyy', String(date.getFullYear()))
    .replaceAll('MM', pad(date.getMonth() + 1))
    .replaceAll('dd', pad(date.getDate()))
    .replaceAll('HH', pad(date.getHours()))
    .replaceAll('mm', pad(date.getMinutes()))
    .replaceAll('ss', pad(date.getSeconds()))
}

/* ------------------------------------------------------------------ */
/* 内嵌表达式 `{{ 路径 | 格式:参数 }}`                                  */
/* ------------------------------------------------------------------ */

/** 内嵌表达式匹配模式：匹配字符串中的 `{{ 路径 | 格式:参数 }}` 片段。 */
export const EXPRESSION_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

/** 表达式内文 `路径 | 格式:参数` 的解析结果。 */
export interface ParsedExpression {
  /** 格式化器的位置参数列表；无格式化段时为空数组。 */
  args: string[]
  /** 格式化器名称（如 `number`、`date`）；表达式未带格式化段时缺省。 */
  formatter?: string
  /** 取值路径，如 `items[0].name`、`$index`。 */
  path: string
}

/** 解析表达式内文（不含 `{{ }}`）：按 `|` 分离路径与格式化器，格式化器参数按 `:` 分离。 */
export function parseExpression(raw: string): ParsedExpression {
  const [pathPart, ...pipeParts] = raw.split('|')
  const parsed: ParsedExpression = { args: [], path: pathPart.trim() }
  if (pipeParts.length > 0) {
    const [name, ...args] = pipeParts.join('|').split(':')
    parsed.formatter = name?.trim() || undefined
    parsed.args =
      args.length > 0 && SINGLE_PATTERN_FORMATTERS.has(parsed.formatter ?? '')
        ? [args.join(':').trim()]
        : args.map((arg) => arg.trim())
  }
  return parsed
}

function applyFormatter(
  value: unknown,
  expression: ParsedExpression,
  warnings: WarningCollector,
): unknown {
  if (!expression.formatter) {
    return value
  }
  if (!Object.hasOwn(FORMATTERS, expression.formatter)) {
    warnings.add(
      trans('core.dataContext.unknownFormatter', {
        bindingPath: expression.path,
        formatterName: expression.formatter,
      }),
    )
    return value
  }
  if (!isFormatterArgsValid(expression.formatter, expression.args)) {
    warnings.add(
      trans('core.dataContext.invalidExcelPattern', {
        bindingPath: expression.path,
      }),
    )
    return value
  }
  return FORMATTERS[expression.formatter](value, expression.args)
}

/**
 * 绑定求值告警收集器：收集求值过程中的告警消息，并按来源去重。
 *
 * @example
 * ```ts
 * const warnings = new WarningCollector()
 * warnings.scope('明细表', () => resolveElementNode(node, context, warnings))
 * for (const message of warnings.list()) console.warn(message)
 * ```
 */
export class WarningCollector {
  private readonly items = new Map<string, string>()
  /** scope() 压入的定位上下文栈（如元素标签），add 时自动附加前缀 */
  private readonly sourceStack: string[] = []

  add(message: string): void {
    const source = this.sourceStack[this.sourceStack.length - 1]
    const text = source
      ? trans('core.dataContext.scopedWarning', { message, source })
      : message
    this.items.set(`${source ?? ''}|${message}`, text)
  }

  list(): string[] {
    return [...this.items.values()]
  }

  /** 在定位上下文中执行 fn：期间产生的告警都带上 source 前缀（可嵌套） */
  scope<T>(source: string, fn: () => T): T {
    this.sourceStack.push(source)
    try {
      return fn()
    } finally {
      this.sourceStack.pop()
    }
  }
}

/** 告警定位标签：优先图层名，退化为「类型#短id」 */
export function elementWarningSource(
  node: Pick<ElementNode, 'id' | 'name' | 'type'>,
): string {
  const name = node.name?.trim()
  return name
    ? trans('core.dataContext.namedElementDescription', {
        elementName: name,
        elementType: node.type,
      })
    : trans('core.dataContext.unnamedElementDescription', {
        elementId: node.id.slice(0, 8),
        elementType: node.type,
      })
}

/**
 * 解析字符串中的全部内嵌表达式。
 * 整串恰为一个表达式时保留原生类型（无格式化器时），否则做字符串拼接。
 * 取值失败输出空串并记录告警。
 */
export function resolveTemplateString(
  text: string,
  context: DataContext,
  warnings: WarningCollector,
  shouldResolve: (path: string) => boolean = () => true,
): unknown {
  const matches = [...text.matchAll(EXPRESSION_PATTERN)]
  if (matches.length === 0) {
    return text
  }
  const isWhole =
    matches.length === 1 &&
    matches[0][0] === text.trim() &&
    text.trim() === text
  if (isWhole) {
    if (!shouldResolve(parseExpression(matches[0][1]).path)) {
      return text
    }
    return resolveExpression(matches[0][1], context, warnings)
  }
  let result = ''
  let cursor = 0
  for (const match of matches) {
    const start = match.index ?? 0
    result += text.slice(cursor, start)
    const value = shouldResolve(parseExpression(match[1]).path)
      ? resolveExpression(match[1], context, warnings)
      : match[0]
    result += value == null ? '' : String(value)
    cursor = start + match[0].length
  }
  result += text.slice(cursor)
  return result
}

/** 求值单个表达式内文：先走延迟求值钩子，路径缺失时记录告警并返回 `undefined`。 */
function resolveExpression(
  raw: string,
  context: DataContext,
  warnings: WarningCollector,
): unknown {
  const expression = parseExpression(raw)
  const deferred = context.deferExpression?.(expression.path, raw)
  if (deferred !== undefined) {
    return deferred
  }
  const value = resolvePath(context, expression.path)
  if (value === undefined) {
    warnings.add(
      trans('core.dataContext.bindingPathMissing', {
        bindingPath: expression.path,
      }),
    )
    return undefined
  }
  return applyFormatter(value, expression, warnings)
}

/** 字符串是否包含绑定表达式（设计时判断绑定状态用） */
export function containsExpression(text: unknown): boolean {
  return typeof text === 'string' && text.includes('{{')
}

/** 去除模板表达式但保留静态文本，供设计态内容测量使用。 */
export function stripTemplateExpressions(text: string): string {
  return text.replace(EXPRESSION_PATTERN, '')
}

/* ------------------------------------------------------------------ */
/* 属性树解析                                                          */
/* ------------------------------------------------------------------ */

/**
 * 递归解析属性树：字符串经 `resolveString` 求值（可返回任意类型），数组与普通对象逐项递归，
 * `skipKeys` 中的键保持原样，其余值原样返回。
 */
export function mapBindingProps(
  value: unknown,
  resolveString: (text: string) => unknown,
  skipKeys: ReadonlySet<string> = new Set<string>(),
): unknown {
  if (typeof value === 'string') {
    return resolveString(value)
  }
  if (Array.isArray(value)) {
    return value.map((item) => mapBindingProps(item, resolveString, skipKeys))
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      result[key] = skipKeys.has(key)
        ? item
        : mapBindingProps(item, resolveString, skipKeys)
    }
    return result
  }
  return value
}

/** 列标题猜测绑定字段：标题与 item 键名一致（或忽略大小写一致）时自动回填 */
export function guessColumnBind(title: string, item: unknown): string {
  if (!isPlainObject(item)) {
    return ''
  }
  if (title in item) {
    return title
  }
  const lower = title.toLowerCase()
  for (const key of Object.keys(item)) {
    if (key.toLowerCase() === lower) {
      return key
    }
  }
  return ''
}

/**
 * 解析单个元素：返回属性已全部求值的元素副本（原节点不变）。
 * 1. 调用元素注册定义的结构化绑定能力；
 * 2. 替换字符串属性内嵌表达式，跳过能力已求值的字段。
 */
export function resolveElementNode(
  node: ElementNode,
  context: DataContext,
  warnings: WarningCollector,
  mode: 'design' | 'preview' | 'render' = 'render',
): ElementNode {
  try {
    return resolveMeasuredElement(node, context, warnings, mode)
  } catch (error) {
    warnings.add(elementFailureWarning(node, error))
    return { ...node, visible: false }
  }
}

/** 解析元素的结构化绑定，并按元素注册定义测量尺寸（mode 传给 measureSize）。 */
function resolveMeasuredElement(
  node: ElementNode,
  context: DataContext,
  warnings: WarningCollector,
  mode: 'design' | 'preview' | 'render',
): ElementNode {
  const resolvedNode = resolveElementBindings(node, context, warnings)
  const size = resolveElementRegistry(context)
    .get(node.type)
    ?.measureSize?.({ mode, node: resolvedNode, props: resolvedNode.props })

  return size ? { ...resolvedNode, ...size } : resolvedNode
}

/**
 * 解析元素的结构化绑定：调用元素定义的 `resolveBindings` 求值属性并返回新元素副本；
 * 求值告警自动附加元素定位信息。
 */
export function resolveElementBindings(
  node: ElementNode,
  context: DataContext,
  warnings: WarningCollector,
): ElementNode {
  return warnings.scope(elementWarningSource(node), () =>
    resolveElementBindingsInner(node, context, warnings),
  )
}

function resolveElementBindingsInner(
  node: ElementNode,
  context: DataContext,
  warnings: WarningCollector,
): ElementNode {
  const registry = resolveElementRegistry(context)
  const resolved = registry.get(node.type)?.resolveBindings?.({
    context,
    node,
    warnings,
  })
  const props = resolved?.props ?? node.props
  const skipKeys = resolved?.skipKeys ?? new Set<string>()
  const resolvedProps = mapBindingProps(
    props,
    (text) => resolveTemplateString(text, context, warnings),
    skipKeys,
  )
  return {
    ...node,
    props: isPlainObject(resolvedProps) ? resolvedProps : { ...props },
  }
}
