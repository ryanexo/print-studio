import { toRaw } from 'vue'

import type {
  SFormGroupSchema,
  SFormLayoutHandle,
  SFormResponsiveColumns,
  SFormSchemaNode,
  SFormValues,
} from './types'

/**
 * 容器宽度断点（与常见 UI 库保持一致的档位）
 */
const CONTAINER_BREAKPOINTS = [
  ['xs', 0],
  ['sm', 768],
  ['md', 992],
  ['lg', 1200],
  ['xl', 1400],
] as const

/**
 * dot-path 段为纯数字时视为数组索引
 */
const ARRAY_INDEX_PATTERN = /^\d+$/

/**
 * 分组节点判别（schema 遍历统一入口）
 */
export function isGroupSchemaNode(
  node: SFormSchemaNode,
): node is SFormGroupSchema {
  return !!node.group
}

/**
 * 按 dot-path 读取值，与 TDesign FormItem 校验取值（lodash get）语义一致
 */
export function getByPath(
  source: SFormValues | undefined,
  path: string,
): unknown {
  let current: unknown = source
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') {
      return undefined
    }
    current = (current as SFormValues)[key]
  }
  return current
}

/**
 * 按 dot-path 写入值，自动创建中间层容器；
 * 下一段为数字索引时中间层创建/复用为数组（如 'items.0.qty'）
 */
export function setByPath(
  target: SFormValues,
  path: string,
  value: unknown,
): void {
  const keys = path.split('.')
  let current: SFormValues = target
  for (let index = 0; index < keys.length - 1; index++) {
    const key = keys[index]
    const nextKey = keys[index + 1]
    if (key === undefined || nextKey === undefined) {
      return
    }
    const next = current[key]
    if (next === null || typeof next !== 'object') {
      current[key] = ARRAY_INDEX_PATTERN.test(nextKey) ? [] : {}
    }
    current = current[key] as SFormValues
  }
  const lastKey = keys.at(-1)
  if (lastKey === undefined) {
    return
  }
  current[lastKey] = value
}

/**
 * 表单值深拷贝（支持嵌套对象 / 数组 / Date），
 * 输出快照与内部 reactive 状态完全断开引用
 */
export function cloneValue(value: unknown): unknown {
  if (value instanceof Date) {
    return new Date(value.getTime())
  }
  if (Array.isArray(value)) {
    return value.map(cloneValue)
  }
  if (value !== null && typeof value === 'object') {
    const source = toRaw(value) as Record<string, unknown>
    const cloned: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(source)) {
      cloned[key] = cloneValue(item)
    }
    return cloned
  }
  return value
}

export function cloneValues(values: SFormValues): SFormValues {
  return cloneValue(values) as SFormValues
}

/**
 * 按 dot-path 集合从快照中剔除字段值（仅删除叶子路径）；
 * 剔除后变空的普通对象父级级联删除（数组容器保留，避免破坏索引语义）
 */
export function omitPaths(
  source: SFormValues,
  paths: Iterable<string>,
): SFormValues {
  const result = cloneValues(source)
  for (const path of paths) {
    const keys = path.split('.')
    const parentKeys = keys.slice(0, -1)
    const lastKey = keys.at(-1)
    if (lastKey === undefined) {
      continue
    }
    let current: SFormValues | undefined = result
    for (const key of parentKeys) {
      const next = current?.[key]
      if (next === null || typeof next !== 'object' || Array.isArray(next)) {
        current = undefined
        break
      }
      current = next as SFormValues
    }
    if (current) {
      delete current[lastKey]
    }
  }
  pruneEmptyContainers(result)
  return result
}

function pruneEmptyContainers(node: SFormValues): void {
  for (const key of Object.keys(node)) {
    const value = node[key]
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      continue
    }
    const child = value as SFormValues
    pruneEmptyContainers(child)
    if (Object.keys(child).length === 0) {
      delete node[key]
    }
  }
}

/**
 * 收集 schema 中全部字段路径（含分组子字段，深度优先）
 */
export function collectFieldPaths(nodes: SFormSchemaNode[]): string[] {
  const paths: string[] = []
  function walk(items: SFormSchemaNode[]): void {
    for (const node of items) {
      if (isGroupSchemaNode(node)) {
        walk(node.group.children)
        continue
      }
      paths.push(node.field)
    }
  }
  walk(nodes)
  return paths
}

/**
 * 收集当前处于隐藏状态的字段路径（显隐判定通过谓词注入；
 * 隐藏分组下的全部子字段视为隐藏，无需逐个求值）
 */
export function collectHiddenFieldPaths(
  nodes: SFormSchemaNode[],
  isHidden: (node: SFormSchemaNode) => boolean,
): string[] {
  const paths: string[] = []
  function walk(items: SFormSchemaNode[], parentHidden: boolean): void {
    for (const node of items) {
      const hidden = parentHidden || isHidden(node)
      if (isGroupSchemaNode(node)) {
        walk(node.group.children, hidden)
        continue
      }
      if (hidden) {
        paths.push(node.field)
      }
    }
  }
  walk(nodes, false)
  return paths
}

/**
 * 构建 字段 → 祖先分组 id 链（外→内）映射，供 reveal 链定位
 */
export function buildAncestorGroups(
  nodes: SFormSchemaNode[],
): Map<string, string[]> {
  const map = new Map<string, string[]>()
  function walk(items: SFormSchemaNode[], trail: string[]): void {
    for (const node of items) {
      if (isGroupSchemaNode(node)) {
        walk(node.group.children, [...trail, node.id])
      } else {
        map.set(node.field, trail)
      }
    }
  }
  walk(nodes, [])
  return map
}

/**
 * reveal 链执行器：由外向内逐层委托布局 handle 定位
 * （根布局负责第一层目标，各层分组布局负责下一层目标直至字段），
 * 任一层未声明处理即返回 false，由调用方回退为滚动定位。
 * handle 均通过回调注入，便于单测与自定义布局替换。
 */
export function executeRevealChain(options: {
  chain: string[]
  field: string
  getGroupHandle: (groupId: string) => SFormLayoutHandle | undefined
  getRootHandle: () => null | SFormLayoutHandle | undefined
}): boolean {
  const { chain, field, getGroupHandle, getRootHandle } = options
  const rootTarget = chain[0] ?? field
  let allHandled = getRootHandle()?.reveal?.(rootTarget) === true

  chain.forEach((groupId, index) => {
    const target = chain[index + 1] ?? field
    const handle = getGroupHandle(groupId)
    if (handle?.reveal?.(target) !== true) {
      allHandled = false
    }
  })
  return allHandled
}

/**
 * 解析当前容器宽度下的列数
 */
export function resolveColumns(
  width: number,
  cols?: number | SFormResponsiveColumns,
): number {
  if (typeof cols === 'number') {
    return Math.max(1, Math.trunc(cols))
  }
  if (cols == null) {
    return 1
  }
  let matched: number | undefined
  let first: number | undefined
  for (const [name, minWidth] of CONTAINER_BREAKPOINTS) {
    const value = cols[name]
    if (value == null) {
      continue
    }
    if (first === undefined) {
      first = value
    }
    if (width >= minWidth) {
      matched = value
    }
  }
  return Math.max(1, matched ?? first ?? 1)
}

export function toCssSize(value: number | string): string {
  return typeof value === 'number' ? `${value}px` : value
}

type GapInput = [number | string, number | string] | number | string | undefined

/**
 * 间距归一化为 [水平间距, 垂直间距] 的 CSS 值
 */
export function normalizeGap(gap: GapInput): {
  columnGap?: string
  rowGap?: string
} {
  if (gap == null) {
    return {}
  }
  if (Array.isArray(gap)) {
    return {
      columnGap: gap[0] == null ? undefined : toCssSize(gap[0]),
      rowGap: gap[1] == null ? undefined : toCssSize(gap[1]),
    }
  }
  return { columnGap: toCssSize(gap), rowGap: toCssSize(gap) }
}

/**
 * 取水平间距的像素数值（用于换行模拟估算）
 */
export function gapToPx(gap: GapInput): number {
  const column = Array.isArray(gap) ? gap[0] : gap
  if (typeof column === 'number') {
    return column
  }
  if (typeof column === 'string') {
    return Number.parseFloat(column) || 0
  }
  return 0
}

/**
 * 把 basis（'50%'、'240px'、数字）折算为像素宽
 */
export function basisToPx(
  basis: number | string,
  containerWidth: number,
): number {
  if (typeof basis === 'number') {
    return basis
  }
  if (basis.endsWith('%')) {
    return (containerWidth * Number.parseFloat(basis)) / 100
  }
  return Number.parseFloat(basis) || 0
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && CSS.escape) {
    return CSS.escape(value)
  }
  return value.replace(/["\\]/g, '\\$&')
}

/**
 * 在容器内查找字段元素（data-sform-field）并滚动到可视区
 */
export function scrollFieldIntoView(
  container: HTMLElement | null | undefined,
  field: string,
): boolean {
  if (!container) {
    return false
  }
  const el = container.querySelector(`[data-sform-field="${cssEscape(field)}"]`)
  if (el && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }
  return el != null
}
