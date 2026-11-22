import type { DataSource, DataSourceField } from './types'

import { splitPath } from './data-context'
import { sourceAsField } from './data-source'

/** 在字段树中按路径段递归查找字段；数组段（数字）跳过索引进入元素字段。 */
function findSchemaField(
  fields: DataSourceField[],
  segments: string[],
): DataSourceField | undefined {
  const [name, ...rest] = segments
  const field = fields.find((candidate) => candidate.name === name)
  if (!field || rest.length === 0) {
    return field
  }
  if (field.type === 'object') {
    return findSchemaField(field.children ?? [], rest)
  }
  if (field.type === 'array' && /^\d+$/.test(rest[0])) {
    return findSchemaField(field.children ?? [], rest.slice(1))
  }
  return undefined
}

/**
 * 在数据源中按绑定路径查找字段，返回该字段在字段树中的定义。
 *
 * 路径须以数据源 key 开头（如 `'orders[0].lines'`），数字段视为数组索引跳过；
 * 路径恰为数据源根键时返回包装后的根字段节点。
 */
export function findSourceField(
  source: DataSource,
  path: string,
): DataSourceField | undefined {
  const [key, ...segments] = splitPath(path)
  if (key !== source.key) {
    return undefined
  }
  if (segments.length === 0) {
    return sourceAsField(source)
  }
  if (source.type === 'object') {
    return findSchemaField(source.schema ?? [], segments)
  }
  if (source.type === 'array' && /^\d+$/.test(segments[0])) {
    return findSchemaField(source.schema ?? [], segments.slice(1))
  }
  return undefined
}

/** 按绑定路径查找数据源中的数组字段；路径不指向 array 类型字段时返回 `undefined`。 */
export function findSourceCollection(
  source: DataSource,
  path: string,
): DataSourceField | undefined {
  const field = findSourceField(source, path)
  return field?.type === 'array' ? field : undefined
}

/**
 * 跨数据源按绑定路径查找字段，返回字段定义及其所属数据源。
 *
 * - 未提供 `relativeTo`：`path` 为含数据源 key 的绝对路径。
 * - 提供 `relativeTo`：`relativeTo` 为数组字段的绝对路径，`path` 为其元素内的相对路径。
 *
 * @example
 * ```ts
 * findBindingField(sources, 'customer.name') // 绝对路径查找
 * findBindingField(sources, 'name', 'orders[0].items') // 相对数组元素查找
 * ```
 */
export function findBindingField(
  sources: DataSource[],
  path: string,
  relativeTo?: string,
): undefined | { field: DataSourceField; source: DataSource } {
  for (const source of sources) {
    const field = relativeTo
      ? findSchemaField(
          findSourceCollection(source, relativeTo)?.children ?? [],
          splitPath(path),
        )
      : findSourceField(source, path)
    if (field) {
      return { field, source }
    }
  }
  return undefined
}

/** 判断数据源内是否含数组字段：根值为数组，或 schema 中任一层字段为数组。 */
export function sourceContainsCollection(source: DataSource): boolean {
  return (
    source.type === 'array' ||
    (source.type === 'object' && containsCollection(source.schema ?? []))
  )
}

/** 递归判断字段树中是否存在数组字段。 */
function containsCollection(fields: DataSourceField[]): boolean {
  return fields.some((field) => {
    return field.type === 'array' || containsCollection(field.children ?? [])
  })
}
