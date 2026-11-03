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

import type { ElementNode } from './types'

/** 循环上下文帧：区块展开时注入当前数组元素 */
export interface LoopFrame {
  /** 绑定的数组路径（如 'items'），便于诊断 */
  collectionPath: string
  item: unknown
  index: number
}

export interface DataContext {
  /** 打印输入根数据（renderPrintTemplate 的 input） */
  root: Record<string, unknown>
  /** 循环帧栈，索引大者为内层 */
  loops: LoopFrame[]
}

export function createDataContext(root: Record<string, unknown>): DataContext {
  return { root, loops: [] }
}

/** 派生子上下文：循环区块为每个副本注入当前 item */
export function createChildContext(parent: DataContext, frame: LoopFrame): DataContext {
  return { root: parent.root, loops: [...parent.loops, frame] }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/* ------------------------------------------------------------------ */
/* 路径解析                                                            */
/* ------------------------------------------------------------------ */

/** 把 'items[0].name' 拆为 ['items', '0', 'name'] */
export function splitPath(path: string): string[] {
  const segments: string[] = []
  const pattern = /([^[.\]]+)|\[(\d+)\]/g
  let match: RegExpExecArray | null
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

const FORMATTERS: Record<string, Formatter> = {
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
    const digits = args[0] !== undefined && args[0] !== '' ? resolveDigits(args[0], -1) : -1
    const fixed = digits >= 0 ? num.toFixed(digits) : String(num)
    const [int, frac] = fixed.split('.')
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    return frac ? `${grouped}.${frac}` : grouped
  },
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
  upper: value => String(value ?? '').toUpperCase(),
  lower: value => String(value ?? '').toLowerCase(),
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

function formatDate(value: unknown, pattern: string): string {
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) {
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

const EXPRESSION_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g

interface ParsedExpression {
  path: string
  formatter?: string
  args: string[]
}

function parseExpression(raw: string): ParsedExpression {
  const [pathPart, ...pipeParts] = raw.split('|')
  const parsed: ParsedExpression = { path: pathPart.trim(), args: [] }
  if (pipeParts.length > 0) {
    const segments = pipeParts.join('|').split(':')
    parsed.formatter = segments[0]?.trim() || undefined
    parsed.args = segments.slice(1).map(arg => arg.trim())
  }
  return parsed
}

function applyFormatter(value: unknown, expression: ParsedExpression, warnings: WarningCollector): unknown {
  if (!expression.formatter) {
    return value
  }
  const formatter = FORMATTERS[expression.formatter]
  if (!formatter) {
    warnings.add(`未知格式化器「${expression.formatter}」（表达式 {{ ${expression.path} | ${expression.formatter} }} 按原值输出）`)
    return value
  }
  return formatter(value, expression.args)
}

export class WarningCollector {
  private readonly items = new Set<string>()

  add(message: string): void {
    this.items.add(message)
  }

  list(): string[] {
    return [...this.items]
  }
}

/**
 * 解析字符串中的全部内嵌表达式。
 * 整串恰为一个表达式时保留原生类型（无格式化器时），否则做字符串拼接。
 * 取值失败输出空串并记录告警。
 */
export function resolveTemplateString(text: string, context: DataContext, warnings: WarningCollector): unknown {
  const matches = [...text.matchAll(EXPRESSION_PATTERN)]
  if (matches.length === 0) {
    return text
  }
  const isWhole = matches.length === 1 && matches[0][0] === text.trim() && text.trim() === text
  if (isWhole) {
    return resolveExpression(matches[0][1], context, warnings)
  }
  let result = ''
  let cursor = 0
  for (const match of matches) {
    const start = match.index ?? 0
    result += text.slice(cursor, start)
    const value = resolveExpression(match[1], context, warnings)
    result += value == null ? '' : String(value)
    cursor = start + match[0].length
  }
  result += text.slice(cursor)
  return result
}

function resolveExpression(raw: string, context: DataContext, warnings: WarningCollector): unknown {
  const expression = parseExpression(raw)
  const value = resolvePath(context, expression.path)
  if (value === undefined) {
    warnings.add(`绑定取值失败: {{ ${expression.path} }}（数据中不存在该路径，已输出为空）`)
    return undefined
  }
  return applyFormatter(value, expression, warnings)
}

/** 字符串是否包含绑定表达式（设计时判断绑定状态用） */
export function containsExpression(text: unknown): boolean {
  return typeof text === 'string' && text.includes('{{')
}

/* ------------------------------------------------------------------ */
/* 属性树解析                                                          */
/* ------------------------------------------------------------------ */

function walkProps(
  value: unknown,
  context: DataContext,
  warnings: WarningCollector,
  skipKeys: ReadonlySet<string>,
): unknown {
  if (typeof value === 'string') {
    return resolveTemplateString(value, context, warnings)
  }
  if (Array.isArray(value)) {
    return value.map(item => walkProps(item, context, warnings, skipKeys))
  }
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      result[key] = skipKeys.has(key) ? item : walkProps(item, context, warnings, skipKeys)
    }
    return result
  }
  return value
}

/** 列标题猜测绑定字段：标题与 item 键名一致（或忽略大小写一致）时自动回填 */
function guessColumnBind(title: string, item: unknown): string {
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
 * 1. 结构化绑定：table 的 bindings.rows ← 数组路径，按 columns[].bind
 *    （未设置时按列标题猜测）逐行生成行数据；
 * 2. 字符串属性内嵌 {{ }} 表达式替换（已由结构化绑定生成的 rows 跳过）。
 */
export function resolveElementNode(node: ElementNode, context: DataContext, warnings: WarningCollector): ElementNode {
  let props: Record<string, unknown> = node.props

  const rowsBinding = node.bindings?.rows
  if (rowsBinding && node.type === 'table') {
    props = resolveTableRows(node, props, rowsBinding, context, warnings)
  }

  const skipKeys = rowsBinding && node.type === 'table' ? new Set(['rows']) : new Set<string>()
  const resolvedProps = walkProps(props, context, warnings, skipKeys)
  return { ...node, props: isPlainObject(resolvedProps) ? resolvedProps : { ...props } }
}

function resolveTableRows(
  node: ElementNode,
  props: Record<string, unknown>,
  rowsBinding: string,
  context: DataContext,
  warnings: WarningCollector,
): Record<string, unknown> {
  const collection = resolvePath(context, rowsBinding)
  if (!Array.isArray(collection)) {
    warnings.add(`表格行绑定失败: bindings.rows = ${rowsBinding}（数据中不存在该数组，保留设计时行数据）`)
    return props
  }
  const columns = Array.isArray(props.columns) ? [...props.columns] as Record<string, unknown>[] : []
  const rows = collection.map((item, index) => {
    const child = createChildContext(context, { collectionPath: rowsBinding, item, index })
    return columns.map((column) => {
      const bind = typeof column.bind === 'string' && column.bind
        ? column.bind
        : guessColumnBind(String(column.title ?? ''), item)
      if (!bind) {
        return ''
      }
      const value = resolvePath(child, bind)
      if (value === undefined) {
        warnings.add(`表格列取值失败: ${rowsBinding}.${bind}（第 ${index + 1} 行，已输出为空）`)
        return ''
      }
      return value == null ? '' : String(value)
    })
  })
  return { ...props, rows }
}
