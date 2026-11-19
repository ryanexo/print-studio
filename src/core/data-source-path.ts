import type { DataSource, DataSourceField } from './types'

import { splitPath } from './data-context'
import { sourceAsField } from './data-source'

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

export function findSourceCollection(
  source: DataSource,
  path: string,
): DataSourceField | undefined {
  const field = findSourceField(source, path)
  return field?.type === 'array' ? field : undefined
}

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

export function sourceContainsCollection(source: DataSource): boolean {
  return (
    source.type === 'array' ||
    (source.type === 'object' && containsCollection(source.schema ?? []))
  )
}

function containsCollection(fields: DataSourceField[]): boolean {
  return fields.some((field) => {
    return field.type === 'array' || containsCollection(field.children ?? [])
  })
}
