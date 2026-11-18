import { trans } from '@/locales/runtime'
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

import { transparentSourceRoot } from './data-source-path'

/** 从任意 JSON 值推断字段结构（递归，数组取首元素结构作为元素字段） */
export function inferSchemaFromValue(value: unknown): DataSourceField[] {
  if (Array.isArray(value)) {
    return [
      {
        children: inferArrayItemFields(value),
        label: trans('core.dataSource.arrayType'),
        name: 'items',
        type: 'array',
      },
    ]
  }
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(
      ([name, item]) => {
        return {
          children: inferFieldChildren(item),
          name,
          type: describeValueType(item),
        }
      },
    )
  }
  return [
    {
      name: 'value',
      type: describeValueType(value),
    },
  ]
}

/** 从示例值推断数据源结构，明确区分根对象与直接绑定的根值。 */
export function inferSourceSchema(
  value: unknown,
): Pick<DataSource, 'rootValue' | 'schema'> {
  return {
    rootValue: describeValueType(value) !== 'object',
    schema: inferSchemaFromValue(value),
  }
}

function inferArrayItemFields(value: unknown[]): DataSourceField[] {
  if (value.length === 0) {
    return []
  }
  return inferSchemaFromValue(value[0])
}

function inferFieldChildren(value: unknown): DataSourceField[] | undefined {
  if (Array.isArray(value)) {
    return inferArrayItemFields(value)
  }
  if (value && typeof value === 'object') {
    return inferSchemaFromValue(value)
  }
  return undefined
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
 * 否则按 schema 类型生成占位值，保证任何模板都能开箱预览。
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

export function sampleFromSource(
  source: Pick<DataSource, 'rootValue' | 'schema'>,
): unknown {
  const root = transparentSourceRoot(source)
  return root ? sampleFromField(root) : sampleFromFields(source.schema)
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
      return [
        sampleFromFields(field.children ?? [{ name: 'value', type: 'string' }]),
      ]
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

/** 清理数据源数组：key 去重、剔除非法项 */
export function normalizeDataSources(sources: DataSource[]): DataSource[] {
  const seen = new Set<string>()
  const result: DataSource[] = []
  for (const source of sources) {
    if (!source || !isValidSourceKey(source.key) || seen.has(source.key)) {
      continue
    }
    seen.add(source.key)
    result.push(source)
  }
  return result
}
