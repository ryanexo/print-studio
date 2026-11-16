import { trans } from '@/locales/runtime'
/**
 * 数据上下文（Data Context）：绑定表达式的解析与求值。
 *
 * - 路径解析：`data.orderNo`、`items[0].name`、相对字段 `quantity`、`$index`
 *   （解析顺序：$index → 循环栈由内向外 → 根数据）
 * - 内嵌表达式：字符串中的 `{{ 路径 | 格式:参数 }}`
 * - 格式化器：number / thousand / currency / date / upper / lower
 * - 节点解析：结构化绑定（表格 rows ← 数组）+ 字符串属性模板替换
 *
 * 纯函数，不依赖 Vue / DOM；展开与渲染管线（document-expand、解析器）共用。
 */

import type { ElementRegistry } from './element-registry'
import type { ElementNode } from './types'

import { resolveElementRegistry } from './element-registry'
import { elementFailureWarning } from './render/element-warning'
/** 循环上下文帧：区块展开时注入当前数组元素 */
export interface LoopFrame {
  /** 绑定的数组路径（如 'items'），便于诊断 */
  collectionPath: string
  index: number
  item: unknown
}

export interface DataContext {
  deferExpression?: (path: string, raw: string) => string | undefined
  elements?: ElementRegistry
  /** 循环帧栈，索引大者为内层 */
  loops: LoopFrame[]
  /** 打印输入根数据（renderPrintTemplate 的 input） */
  root: Record<string, unknown>
}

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
 * 1. `$index` → 最内层循环的当前序号
 * 2. 首段在循环帧 item 上（由内向外查找）→ 相对当前行取值
 * 3. 否则回退根数据（input 顶层键）
 */
export function resolvePath(context: DataContext, path: string): unknown {
  const trimmed = path.trim()
  if (!trimmed) {
    return undefined
  }
  if (trimmed === '$index') {
    return context.loops[context.loops.length - 1]?.index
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

type Formatter = (value: unknown, args: string[]) => string

const FORMATTER_ARGUMENT_PARSERS: Partial<
  Record<string, (raw: string) => string[]>
> = {
  date: (raw) => [raw.trim()],
}

const FORMATTERS: Record<string, Formatter> = {
  currency: (value, args) => {
    const num = Number(value)
    if (!Number.isFinite(num)) {
      return String(value ?? '')
    }
    const symbol = args[0] !== undefined && args[0] !== '' ? args[0] : '¥'
    const digits = resolveDigits(args[1], 2)
    return symbol + FORMATTERS.thousand(num.toFixed(digits), [])
  },
  date: (value, args) => formatDate(value, args[0] ?? 'yyyy-MM-dd'),
  lower: (value) => String(value ?? '').toLowerCase(),
  number: (value, args) => {
    const num = Number(value)
    if (!Number.isFinite(num)) {
      return String(value ?? '')
    }
    return num.toFixed(resolveDigits(args[0], 2))
  },
  thousand: (value, args) => {
    const num = Number(value)
    if (!Number.isFinite(num)) {
      return String(value ?? '')
    }
    const digits =
      args[0] !== undefined && args[0] !== '' ? resolveDigits(args[0], -1) : -1
    const fixed = digits >= 0 ? num.toFixed(digits) : String(num)
    const [int, frac] = fixed.split('.')
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return frac ? `${grouped}.${frac}` : grouped
  },
  upper: (value) => String(value ?? '').toUpperCase(),
}

function resolveDigits(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') {
    return fallback
  }
  const digits = Number(raw)
  if (!Number.isFinite(digits)) {
    return fallback
  }
  return Math.max(0, Math.min(20, Math.trunc(digits)))
}

/**
 * 按名称应用格式化器（number / thousand / currency / date / upper / lower）。
 * 供表格列格式化等无法走内嵌表达式的场景复用；未知格式化器原样返回字符串。
 */
export function formatValue(
  value: unknown,
  formatter: string,
  args: string[] = [],
): string {
  const fn = FORMATTERS[formatter]
  if (!fn) {
    return String(value ?? '')
  }
  return fn(value, args)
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

export const EXPRESSION_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

export interface ParsedExpression {
  args: string[]
  formatter?: string
  path: string
}

export function parseExpression(raw: string): ParsedExpression {
  const [pathPart, ...pipeParts] = raw.split('|')
  const parsed: ParsedExpression = { args: [], path: pathPart.trim() }
  if (pipeParts.length > 0) {
    const [name, ...args] = pipeParts.join('|').split(':')
    parsed.formatter = name?.trim() || undefined
    const parseArgs = FORMATTER_ARGUMENT_PARSERS[parsed.formatter ?? '']
    parsed.args =
      parseArgs && args.length > 0
        ? parseArgs(args.join(':'))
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
  const formatter = FORMATTERS[expression.formatter]
  if (!formatter) {
    warnings.add(
      trans('core.dataContext.unknownFormatter', {
        bindingPath: expression.path,
        formatterName: expression.formatter,
      }),
    )
    return value
  }
  return formatter(value, expression.args)
}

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
    const isTextContent =
      (value.format === 'plain' || value.format === 'rich') &&
      typeof value.value === 'string'
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      if (skipKeys.has(key)) {
        result[key] = item
        continue
      }

      const resolved = mapBindingProps(item, resolveString, skipKeys)
      if (isTextContent && key === 'value') {
        result[key] = resolved == null ? '' : String(resolved)
      } else {
        result[key] = resolved
      }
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
