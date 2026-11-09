import type { ParsedExpression } from './data-context'
import type { DataSource, SchemaFieldType } from './types'

import { EXPRESSION_PATTERN, parseExpression } from './data-context'
import { findBindingField } from './data-source-path'
import { documentVariableRegistry } from './document-variables'

export interface BindingVariable {
  args: string[]
  formatter?: string
  path: string
}

export type TemplateSegment =
  | { expression: string; kind: 'variable'; variable: BindingVariable }
  | { kind: 'text'; text: string }

export interface BindingVariableField {
  label: string
  type?: SchemaFieldType
}

const DOCUMENT_PREFIX = '$document.'

export function parseBindingVariable(raw: string): BindingVariable {
  const parsed: ParsedExpression = parseExpression(raw)
  return { args: parsed.args, formatter: parsed.formatter, path: parsed.path }
}

export function serializeBindingVariable(variable: BindingVariable): string {
  const parts = [variable.path]
  if (variable.formatter) {
    parts.push([variable.formatter, ...variable.args].join(':'))
  }
  return `{{ ${parts.join(' | ')} }}`
}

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

/** 解析变量对应的字段展示名与数据类型；文档变量优先，其次数据源字段树 */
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
      ? { label: definition.label(), type: definition.type }
      : undefined
  }

  const match = findBindingField(sources, path, relativeTo)
  if (!match) {
    return undefined
  }

  return {
    label: match.field.label || match.field.name,
    type: match.field.type,
  }
}
