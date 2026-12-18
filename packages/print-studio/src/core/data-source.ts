/**
 * 数据源辅助：结构（Schema）推断、示例输入构建。
 * 纯函数，不依赖 Vue / DOM。
 *
 * 数据源既可导入真实示例 JSON 自动生成 schema，也可以只手工声明结构——
 * 设计模板时没有真实订单数据，设计器依然知道有哪些字段可供绑定。
 */

import type {
  DataSource,
  DataSourceField,
  PrintDocument,
  SchemaFieldType,
} from './types'

import { trans } from '../locales/runtime'
import { SCHEMA_FIELD_TYPES } from './types'

/** 判断 schema 字段类型是否含下级字段（object / array）。 */
export function hasSchemaFields(type: SchemaFieldType): boolean {
  return type === 'object' || type === 'array'
}

/** 将数据源包装为字段树根节点：字段名为 key，object / array 数据源携带其 schema。 */
export function sourceAsField(source: DataSource): DataSourceField {
  return {
    children: hasSchemaFields(source.type) ? source.schema : undefined,
    label: source.label,
    name: source.key,
    type: source.type,
  }
}

/**
 * 从示例值推断数据源的类型与字段树 schema；数组按首项推断元素字段。
 *
 * @example
 * ```ts
 * const { type, schema } = inferSourceSchema([{ quantity: 2 }])
 * // type: 'array'，schema: [{ name: 'quantity', type: 'number' }]
 * ```
 */
export function inferSourceSchema(
  value: unknown,
): Pick<DataSource, 'schema' | 'type'> {
  return { schema: inferFieldChildren(value), type: describeValueType(value) }
}

/** 递归推断子字段列表：数组取首项推断；值非对象时返回 `undefined`，数组元素非对象时返回空列表。 */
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

/** 按值推断 schema 字段类型；符合日期格式的字符串识别为 `date`，其余对象、标量按 `typeof` 归类。 */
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
 * 构建打印输入：按数据源 key 合并各数据源的示例值——有 `sampleData` 时直接使用，
 * 否则按 type 与 schema 生成占位值，保证任何模板都有可渲染的数据。
 *
 * @example
 * ```ts
 * const input = buildSampleInput(store.document.data)
 * const ctx = createDataContext(input)
 * ```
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

/** 按数据源的 type 与 schema 生成该数据源的占位示例值。 */
export function sampleFromSource(source: DataSource): unknown {
  return sampleFromField(sourceAsField(source))
}

/** 按字段树生成占位示例对象：以字段名为键、占位值为值。 */
export function sampleFromFields(fields: DataSourceField[]): unknown {
  return Object.fromEntries(
    fields.map((field) => [field.name, sampleFromField(field)]),
  )
}

/** 生成单个字段的占位值：array 为含一个样本元素的数组、object 递归展开，标量按类型取固定值，文本字段优先使用 label。 */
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

/** 字段树的扁平路径项，供绑定选择器展示与构造绑定路径。 */
export interface FieldPathOption {
  /** array 元素内的相对路径列表（表格列绑定用） */
  children?: FieldPathOption[]
  /** 是否为数组字段（可作为循环区块等集合绑定的目标）。 */
  isCollection: boolean
  /** 字段展示名：优先 label，缺省为字段名。 */
  label: string
  /** 绑定路径（不含数据源根键），如 'customer.name' */
  path: string
  /** 字段的 schema 数据类型。 */
  type: SchemaFieldType
}

/**
 * 将字段树展开为扁平路径列表：object 子字段展开为带路径前缀的同级项，
 * array 字段通过 `children` 携带元素内的相对路径项。
 * `scalar` 模式只返回标量字段，嵌套数组的子字段使用首项路径，如 `prices[0].value`。
 */
export function flattenSourceFields(
  fields: DataSourceField[],
  parentPath = '',
  mode: 'scalar' | 'tree' = 'tree',
): FieldPathOption[] {
  const options: FieldPathOption[] = []
  for (const field of fields) {
    const path = parentPath ? `${parentPath}.${field.name}` : field.name
    if (
      mode === 'scalar' &&
      (field.type === 'array' || field.type === 'object')
    ) {
      const prefix = field.type === 'array' ? `${path}[0]` : path
      options.push(...flattenSourceFields(field.children ?? [], prefix, mode))
      continue
    }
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

/**
 * 校验数据源 key 是否合法：以字母或下划线开头，其余为字母、数字或下划线。
 *
 * key 同时作为打印输入的顶层键与绑定表达式的首段路径。
 */
export function isValidSourceKey(key: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)
}

/** 判断值是否为合法的 schema 字段类型。 */
function isSchemaFieldType(value: unknown): value is SchemaFieldType {
  return SCHEMA_FIELD_TYPES.some((type) => type === value)
}

/** 规范化原始字段树：剔除缺少合法 name / type 的项，object / array 递归处理子字段。 */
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

/** 校验并规范化单个原始数据源；key 或 type 非法时返回 `undefined`。 */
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

/**
 * 清理导入的原始数据源：逐项校验与规范化，按 key 去重；非数组输入返回空数组。
 */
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
