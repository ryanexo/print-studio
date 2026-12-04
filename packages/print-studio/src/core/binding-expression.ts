import type { ParsedExpression } from './data-context'
import type { DataSource, SchemaFieldType } from './types'

import { EXPRESSION_PATTERN, parseExpression } from './data-context'
import { findBindingField } from './data-source-path'
import { documentVariableRegistry } from './document-variables'

/** 绑定变量的结构化表示：绑定路径与可选格式化器及其参数。 */
export interface BindingVariable {
  /** 格式化器的位置参数列表（表达式内按 `:` 分隔的原始文本）；无参数时为空数组。 */
  args: string[]
  /** 格式化器名称（如 `number`、`date`）；表达式未带格式化段时缺省。 */
  formatter?: string
  /** 取值路径，如 `customer.name`、`$document.pageNumber`；不含 `{{ }}` 与格式化段。 */
  path: string
}

/** 模板字符串的片段：静态文本或绑定变量。 */
export type TemplateSegment =
  | {
      /** 变量的原始表达式全文（含 `{{ }}`），便于原样回写。 */
      expression: string
      /** 片段种类标记：绑定变量。 */
      kind: 'variable'
      /** 解析后的绑定变量结构。 */
      variable: BindingVariable
    }
  | {
      /** 片段种类标记：静态文本。 */
      kind: 'text'
      /** 静态文本内容。 */
      text: string
    }

/** 绑定变量对应的字段信息：展示名、来源与数据类型。 */
export interface BindingVariableField {
  /** 字段的展示名：优先字段 label，缺省为字段名。 */
  label: string
  /** 字段所属的数据源或文档变量命名空间。 */
  source:
    | (Pick<DataSource, 'key' | 'label'> & { kind: 'dataSource' })
    | { kind: 'document' }
  /** 字段的 schema 数据类型；无法确定时缺省。 */
  type?: SchemaFieldType
}

const DOCUMENT_PREFIX = '$document.'

/** 解析表达式内文（不含 `{{ }}`）为绑定变量结构。 */
export function parseBindingVariable(raw: string): BindingVariable {
  const parsed: ParsedExpression = parseExpression(raw)
  return { args: parsed.args, formatter: parsed.formatter, path: parsed.path }
}

/** 将绑定变量序列化为完整的绑定表达式 `{{ 路径 | 格式:参数 }}`。 */
export function serializeBindingVariable(variable: BindingVariable): string {
  const parts = [variable.path]
  if (variable.formatter) {
    parts.push([variable.formatter, ...variable.args].join(':'))
  }
  return `{{ ${parts.join(' | ')} }}`
}

/** 构造文档变量的绑定路径：`$document.` 前缀 + 变量名。 */
export function createDocumentVariablePath(name: string): string {
  return `${DOCUMENT_PREFIX}${name}`
}

/** 字符串 → 文本 / 变量片段序列；变量保留原始表达式，便于原样回写 */
export function parseTemplateSegments(text: string): TemplateSegment[] {
  const segments: TemplateSegment[] = []
  let cursor = 0

  for (const match of text.matchAll(EXPRESSION_PATTERN)) {
    const start = match.index ?? 0
    if (start > cursor) {
      segments.push({ kind: 'text', text: text.slice(cursor, start) })
    }
    segments.push({
      expression: match[0],
      kind: 'variable',
      variable: parseBindingVariable(match[1]),
    })
    cursor = start + match[0].length
  }

  if (cursor < text.length) {
    segments.push({ kind: 'text', text: text.slice(cursor) })
  }

  return segments
}

/** 解析变量对应的字段与来源；文档变量优先，其次数据源字段树。 */
export function resolveBindingVariableField(
  path: string,
  sources: DataSource[],
  relativeTo?: string,
): BindingVariableField | undefined {
  if (path.startsWith(DOCUMENT_PREFIX)) {
    const definition = documentVariableRegistry.get(
      path.slice(DOCUMENT_PREFIX.length),
    )
    return definition
      ? {
          label: definition.label(),
          source: { kind: 'document' },
          type: definition.type,
        }
      : undefined
  }

  const match = findBindingField(sources, path, relativeTo)
  if (!match) {
    return undefined
  }

  return {
    label: match.field.label || match.field.name,
    source: {
      key: match.source.key,
      kind: 'dataSource',
      label: match.source.label,
    },
    type: match.field.type,
  }
}
