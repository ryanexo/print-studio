import type { DataSource, DataSourceField } from './types'

import { splitPath } from './data-context'

export function transparentSourceRoot(
  source: DataSource,
): DataSourceField | undefined {
  const fields = source.schema
  return fields.length === 1 && fields[0].type === 'array'
    ? fields[0]
    : undefined
}

export function findSchemaField(
  fields: DataSourceField[],
  path: string,
): DataSourceField | undefined {
  let current = fields
  let found: DataSourceField | undefined
  for (const segment of splitPath(path)) {
    if (found?.type === 'array' && /^\d+$/.test(segment)) {
      continue
    }
    found = current.find((field) => field.name === segment)
    if (!found) {
      return undefined
    }
    current = found.children ?? []
  }
  return found
}

export function findSourceField(
  source: DataSource,
  path: string,
): DataSourceField | undefined {
  const [key, ...segments] = splitPath(path)
  if (key !== source.key) {
    return undefined
  }
  const root = transparentSourceRoot(source)
  if (segments.length === 0) {
    return root
  }
  if (root && /^\d+$/.test(segments[0])) {
    return findSchemaField(root.children ?? [], segments.slice(1).join('.'))
  }
  return findSchemaField(source.schema, segments.join('.'))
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
          path,
        )
      : findSourceField(source, path)
    if (field) {
      return { field, source }
    }
  }
  return undefined
}

export function containsCollection(fields: DataSourceField[]): boolean {
  return fields.some((field) => {
    return field.type === 'array' || containsCollection(field.children ?? [])
  })
}
