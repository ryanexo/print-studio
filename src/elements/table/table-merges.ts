import { createDataContext, resolvePath } from '@/core/data-context'

import type { TableCellMerge, TableMergeRule, TableProps } from './table-style'

import { normalizeTableMergeRules } from './table-style'

export function resolveTableMerges(props: TableProps): TableCellMerge[] {
  const rows = props.rows ?? []
  const result: TableCellMerge[] = []
  const occupied = new Set<string>()

  function add(merge: TableCellMerge): void {
    const { col, colspan, row, rowspan } = merge
    if (
      ![row, col, rowspan, colspan].every(Number.isInteger) ||
      row < 0 ||
      col < 0 ||
      rowspan < 1 ||
      colspan < 1 ||
      row >= rows.length ||
      col >= props.columns.length
    ) {
      return
    }
    const endRow = Math.min(rows.length, row + rowspan)
    const endCol = Math.min(props.columns.length, col + colspan)
    if (endRow - row === 1 && endCol - col === 1) {
      return
    }
    for (let rowIndex = row; rowIndex < endRow; rowIndex++) {
      for (let colIndex = col; colIndex < endCol; colIndex++) {
        if (occupied.has(`${rowIndex}:${colIndex}`)) {
          return
        }
      }
    }
    result.push({ col, colspan: endCol - col, row, rowspan: endRow - row })
    for (let rowIndex = row; rowIndex < endRow; rowIndex++) {
      for (let colIndex = col; colIndex < endCol; colIndex++) {
        occupied.add(`${rowIndex}:${colIndex}`)
      }
    }
  }

  function fieldValue(rowIndex: number, field: string): unknown {
    if (props.sourceRows) {
      return resolvePath(
        createDataContext({ item: props.sourceRows[rowIndex] }),
        `item.${field}`,
      )
    }
    const columnIndex = props.columns.findIndex((column) => {
      return (
        (!column.rowNumber && column.bind === field) || column.title === field
      )
    })
    const index = columnIndex >= 0 ? columnIndex : Number(field)
    return rows[rowIndex]?.[index]
  }

  for (const merge of props.resolvedMerges ?? props.merges ?? []) {
    add(merge)
  }
  if (props.resolvedMerges) {
    return result
  }
  const rules: TableMergeRule[] = normalizeTableMergeRules(props.mergeRules)
  props.columns.forEach((column, col) => {
    if (column.mergeSame) {
      rules.push({
        columns: [col],
        fields:
          props.sourceRows && !column.rowNumber && column.bind
            ? [column.bind]
            : [],
        type: 'fields',
      })
    }
  })
  for (const rule of rules) {
    for (const col of rule.columns) {
      let start = 0
      function values(rowIndex: number): unknown[] {
        if (rule.fields?.length) {
          return rule.fields.map((field) => {
            return fieldValue(rowIndex, field)
          })
        }
        return [rows[rowIndex]?.[col]]
      }
      for (let end = 1; end <= rows.length; end++) {
        const previous = values(end - 1)
        const current = end < rows.length ? values(end) : []
        const equal =
          !occupied.has(`${end - 1}:${col}`) &&
          !occupied.has(`${end}:${col}`) &&
          previous.length === current.length &&
          previous.every((value, index) => {
            return (
              value !== '' &&
              value !== null &&
              value !== undefined &&
              Object.is(value, current[index])
            )
          })
        if (!equal) {
          add({ col, colspan: 1, row: start, rowspan: end - start })
          start = end
        }
      }
    }
  }
  return result
}

export function sliceTableMerges(
  merges: TableCellMerge[],
  start: number,
  count: number,
): TableCellMerge[] {
  return merges.flatMap((merge) => {
    const first = Math.max(start, merge.row)
    const last = Math.min(start + count, merge.row + merge.rowspan)
    if (last <= first) {
      return []
    }
    return [{ ...merge, row: first - start, rowspan: last - first }]
  })
}
