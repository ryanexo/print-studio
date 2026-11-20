/**
 * 数据源辅助：结构（Schema）推断、示例输入构建。
 * 纯函数，不依赖 Vue / DOM。
 *
 * 数据源既可导入真实示例 JSON 自动生成 schema，也可以只手工声明结构——
 * 设计模板时没有真实订单数据，设计器依然知道有哪些字段可供绑定。
 */

import { trans } from '@/locales/runtime'

import type {
  DataSource,
  DataSourceField,
  PrintDocument,
  SchemaFieldType,
} from './types'

import { SCHEMA_FIELD_TYPES } from './types'

export function hasSchemaFields(type: SchemaFieldType): boolean {
  return type === 'object' || type === 'array'
}

export function sourceAsField(source: DataSource): DataSourceField {
  return {
    children: hasSchemaFields(source.type) ? source.schema : undefined,
    label: source.label,
    name: source.key,
    type: source.type,
  }
}

/** 从示例值推断数据源类型及字段（数组根据首项推断）。 */
export function inferSourceSchema(
  value: unknown,
): Pick<DataSource, 'schema' | 'type'> {
  return { schema: inferFieldChildren(value), type: describeValueType(value) }
}

function inferFieldChildren(value: unknown): DataSourceField[] | undefined {
  const item: unknown = Array.isArray(value) ? value[0] : value
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return Array.isArray(value) ? [] : undefined
  }
  return Object.entries(item).map(([name, fieldValue]) => {
    return {
      children: inferFieldChildren(fieldValue),
      name,
      type: describeValueType(fieldValue),
    }
  })
}

function describeValueType(value: unknown): SchemaFieldType {
  if (typeof value === 'number') {
    return 'number'
  }
  if (typeof value === 'boolean') {
    return 'boolean'
  }
  if (typeof value === 'string' && isDateString(value)) {
    return 'date'
  }
  if (Array.isArray(value)) {
    return 'array'
  }
  if (value && typeof value === 'object') {
    return 'object'
  }
  return 'string'
}

function isDateString(value: string): boolean {
  return /^\d{4}-\d{2}(-\d{2})?([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(value)
}

/**
 * 打印输入构建：合并全部数据源——有 sampleData 用之，
 * 否则按 type 和 schema 生成占位值，保证任何模板都能开箱预览。
 */
export function buildSampleInput(
  document: PrintDocument,
): Record<string, unknown> {
  return Object.fromEntries(
    (document.dataSources ?? []).map((source) => {
      const sample =
        source.sampleData === undefined
          ? sampleFromSource(source)
          : source.sampleData
      return [source.key, sample]
    }),
  )
}

export function sampleFromSource(source: DataSource): unknown {
  return sampleFromField(sourceAsField(source))
}

/** 按 schema 字段树生成占位示例值 */
export function sampleFromFields(fields: DataSourceField[]): unknown {
  return Object.fromEntries(
    fields.map((field) => [field.name, sampleFromField(field)]),
  )
}

export function sampleFromField(field: DataSourceField): unknown {
  switch (field.type) {
    case 'array':
      return field.children?.length ? [sampleFromFields(field.children)] : []
    case 'boolean':
      return true
    case 'date':
      return new Date().toISOString().slice(0, 10)
    case 'number':
      return 100
    case 'object':
      return sampleFromFields(field.children ?? [])
    default:
      return (
        field.label ||
        trans('core.dataSource.sampleValue', { fieldName: field.name })
      )
  }
}

/** 数据源扁平字段树 → 绑定选择器用的路径列表（含类型），数组字段标注 isCollection */
export interface FieldPathOption {
  /** array 元素内的相对路径列表（表格列绑定用） */
  children?: FieldPathOption[]
  isCollection: boolean
  label: string
  /** 绑定路径（不含数据源根键），如 'customer.name' */
  path: string
  type: SchemaFieldType
}

export function flattenSourceFields(
  fields: DataSourceField[],
  parentPath = '',
): FieldPathOption[] {
  const options: FieldPathOption[] = []
  for (const field of fields) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name
    const option: FieldPathOption = {
      isCollection: field.type === 'array',
      label: field.label || field.name,
      path,
      type: field.type,
    }
    if (field.type === 'array' && field.children?.length) {
      option.children = flattenSourceFields(field.children)
    }
    if (field.type === 'object' && field.children?.length) {
      options.push(option, ...flattenSourceFields(field.children, path))
    } else {
      options.push(option)
    }
  }
  return options
}

/** 数据源 key 规范：作为 input 顶层键与表达式首段，仅允许字母数字下划线 */
export function isValidSourceKey(key: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)
}

function isSchemaFieldType(value: unknown): value is SchemaFieldType {
  return SCHEMA_FIELD_TYPES.some((type) => type === value)
}

function normalizeSchema(raw: unknown): DataSourceField[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }

  const fields: DataSourceField[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const { children, label, name, type } = entry as Partial<DataSourceField>
    if (typeof name !== 'string' || !isSchemaFieldType(type)) {
      continue
    }

    const field: DataSourceField = { name, type }
    if (typeof label === 'string') {
      field.label = label
    }
    const nestedFields = hasSchemaFields(type)
      ? normalizeSchema(children)
      : undefined
    if (nestedFields) {
      field.children = nestedFields
    }
    fields.push(field)
  }
  return fields
}

function normalizeDataSource(raw: unknown): DataSource | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }
  const { description, key, label, sampleData, schema, type } =
    raw as Partial<DataSource>
  if (
    typeof key !== 'string' ||
    !isValidSourceKey(key) ||
    !isSchemaFieldType(type)
  ) {
    return undefined
  }

  const normalized: DataSource = {
    key,
    label: typeof label === 'string' ? label : key,
    type,
  }
  if (typeof description === 'string') {
    normalized.description = description
  }
  if (sampleData !== undefined) {
    normalized.sampleData = sampleData
  }
  const fields = hasSchemaFields(type) ? normalizeSchema(schema) : undefined
  if (fields) {
    normalized.schema = fields
  }
  return normalized
}

/** 清理导入的数据源：校验类型、规范化字段树并按 key 去重。 */
export function normalizeDataSources(raw: unknown): DataSource[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const seen = new Set<string>()
  const result: DataSource[] = []
  for (const entry of raw) {
    const source = normalizeDataSource(entry)
    if (source && !seen.has(source.key)) {
      seen.add(source.key)
      result.push(source)
    }
  }
  return result
}
