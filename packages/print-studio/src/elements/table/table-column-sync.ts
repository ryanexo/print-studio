import type { TableColumnInput } from './table-structure'
import type { TableProps } from './table-style'

import { splitPath } from '../../core/data-context'
import { insertTableColumns, reindexTableColumns } from './table-structure'

/** 将数组下标的点号与方括号写法归一为同一字段。 */
export function tableBindingKey(path = ''): string {
  return splitPath(path.trim()).join('.')
}

/** 保留全部匹配列的相对次序；同一绑定可同时用于文本和媒体列。 */
export function planTableColumns(
  bindings: (string | undefined)[],
  fields: TableColumnInput[],
  options: { append: boolean; keepManual: boolean; keepNumbers: boolean },
) {
  const keys = bindings.map(tableBindingKey)
  const existing = new Set(keys)
  const selected = new Set(fields.map((field) => tableBindingKey(field.bind)))
  const retained = keys.flatMap((key, index) => {
    let keep = selected.has(key)
    if (key === '$rowNumber') {
      keep = options.keepNumbers
    } else if (!key) {
      keep = options.keepManual
    }
    return options.append || keep ? [index] : []
  })
  const inserted = fields.filter(
    (field) => !existing.has(tableBindingKey(field.bind)),
  )
  return { inserted, removed: keys.length - retained.length, retained }
}

/** 复用列重排的合并保护和关联坐标映射；无变更时返回原引用。 */
export function applyTableColumns(
  table: TableProps,
  widthMm: number,
  plan: ReturnType<typeof planTableColumns>,
): null | TableProps {
  const { inserted, removed, retained } = plan
  if (!removed && !inserted.length) {
    return table
  }
  const base = removed ? reindexTableColumns(table, retained) : table
  if (!base || !inserted.length) {
    return base
  }
  return insertTableColumns(base, widthMm, inserted)
}
