import type { TableCellMerge, TableColumn, TableProps } from './table-style'

import { round } from '../../core/units'

/** 表头行文本：headerRows 存在时直接返回，否则由列标题派生单行。 */
export function tableHeaderRows(props: TableProps): string[][] {
  if (props.headerRows?.length) {
    return props.headerRows
  }
  return [
    props.columns.map((column) => {
      return column.title
    }),
  ]
}

/**
 * 切换自定义表头模式：custom 时把当前表头物化为可编辑的 headerRows
 * 并清空表头合并；否则移除 headerRows / headerMerges，回到列标题派生。
 */
export function changeTableHeaderMode(
  props: TableProps,
  custom: boolean,
): Partial<TableProps> {
  if (custom) {
    return {
      headerMerges: [],
      headerRows: tableHeaderRows(props).map((row) => {
        return [...row]
      }),
    }
  }
  return { headerMerges: undefined, headerRows: undefined }
}

/**
 * 按新列顺序映射手动合并：跨度内的列保持连续时平移锚点，
 * 列被删除导致跨度断裂时返回 null（调用方应放弃本次重排）。
 *
 * @param order - 新列位次 → 旧列索引的映射。
 */
export function remapTableMerges(
  merges: TableCellMerge[],
  order: number[],
): null | TableCellMerge[] {
  const result: TableCellMerge[] = []
  for (const merge of merges) {
    const positions = order.flatMap((oldIndex, newIndex) => {
      if (oldIndex >= merge.col && oldIndex < merge.col + merge.colspan) {
        return [newIndex]
      }
      return []
    })
    if (
      positions.length !== merge.colspan ||
      positions[positions.length - 1] - positions[0] + 1 !== merge.colspan ||
      order[positions[0]] !== merge.col
    ) {
      return null
    }
    result.push({ ...merge, col: positions[0] })
  }
  return result
}

/**
 * 按新列顺序重排表格的全部列相关状态：列定义、表头行、手动合并、
 * 字段值合并规则、汇总列配置、单元格覆盖与行数据。
 * insertedColumn 用于填充新插入位置的列定义；合并无法映射时返回 null。
 *
 * @param order - 新列位次 → 旧列索引的映射。
 */
export function reindexTableColumns(
  props: TableProps,
  order: number[],
  insertedColumn?: TableColumn,
): null | TableProps {
  const headerMerges = remapTableMerges(props.headerMerges ?? [], order)
  const merges = remapTableMerges(props.merges ?? [], order)
  if (!headerMerges || !merges) {
    return null
  }
  const columns = order.map((index) => {
    const column = props.columns[index] ?? insertedColumn
    if (!column) {
      throw new Error('Missing column definition')
    }
    return { ...column }
  })
  const summaryColumns: TableProps['summary']['columns'] = {}
  order.forEach((oldIndex, newIndex) => {
    const config = props.summary.columns[String(oldIndex)]
    if (config) {
      summaryColumns[String(newIndex)] = { ...config }
    }
  })
  const cellOverrides: TableProps['cellOverrides'] = {}
  for (const [key, value] of Object.entries(props.cellOverrides ?? {})) {
    const [row, col] = key.split(':').map(Number)
    const mapped = order.indexOf(col)
    if (mapped >= 0) {
      cellOverrides[`${row}:${mapped}`] = { ...value }
    }
  }
  return {
    ...props,
    cellOverrides,
    columns,
    headerMerges,
    headerRows: props.headerRows?.map((row) => {
      return order.map((index) => {
        return row[index] ?? ''
      })
    }),
    mergeRules: props.mergeRules
      ?.map((rule) => {
        return {
          ...rule,
          columns: rule.columns
            .map((index) => {
              return order.indexOf(index)
            })
            .filter((index) => {
              return index >= 0
            }),
        }
      })
      .filter((rule) => {
        return rule.columns.length > 0
      }),
    merges,
    rows: props.rows.map((row) => {
      return order.map((index) => {
        return row[index] ?? ''
      })
    }),
    summary: { ...props.summary, columns: summaryColumns, values: undefined },
  }
}

/**
 * 将表格起止坐标间的选区扩展到完整覆盖所有相交的合并单元格。
 *
 * @example
 * tableCellSelection({ col: 0, row: 0 }, { col: 1, row: 0 }, [])
 */
export function tableCellSelection(
  start: { col: number; row: number },
  end: { col: number; row: number },
  merges: TableCellMerge[],
): TableCellMerge {
  let left = Math.min(start.col, end.col)
  let right = Math.max(start.col, end.col) + 1
  let top = Math.min(start.row, end.row)
  let bottom = Math.max(start.row, end.row) + 1
  let expanded = true
  while (expanded) {
    expanded = false
    for (const merge of merges) {
      if (
        merge.col >= right ||
        merge.col + merge.colspan <= left ||
        merge.row >= bottom ||
        merge.row + merge.rowspan <= top
      ) {
        continue
      }
      const bounds = [
        Math.min(left, merge.col),
        Math.max(right, merge.col + merge.colspan),
        Math.min(top, merge.row),
        Math.max(bottom, merge.row + merge.rowspan),
      ]
      if (
        bounds[0] !== left ||
        bounds[1] !== right ||
        bounds[2] !== top ||
        bounds[3] !== bottom
      ) {
        ;[left, right, top, bottom] = bounds
        expanded = true
      }
    }
  }
  return { col: left, colspan: right - left, row: top, rowspan: bottom - top }
}

/**
 * 拖动第 index 与 index + 1 列之间分隔线时的宽度调整：两列总宽不变、
 * 按 deltaMm 此消彼长，受两列 min/max 约束钳制，结果写为 fixed 宽度（mm）。
 */
export function resizeTableColumnPair(
  columns: TableColumn[],
  widths: number[],
  index: number,
  deltaMm: number,
  minimumWidthMm = 0.2,
): TableColumn[] {
  const nextIndex = index + 1
  const total = widths[index] + widths[nextIndex]
  const column = columns[index]
  const next = columns[nextIndex]
  if (!column || !next || !Number.isFinite(total)) {
    return columns
  }
  const minimum = Math.max(
    Math.min(widths[index], Math.max(0.2, minimumWidthMm)),
    column.minWidthMm ?? 0,
    total - (next.maxWidthMm || total),
  )
  const maximum = Math.min(
    total -
      Math.max(
        Math.min(widths[nextIndex], Math.max(0.2, minimumWidthMm)),
        next.minWidthMm ?? 0,
      ),
    column.maxWidthMm || total,
  )
  if (maximum < minimum) {
    return columns
  }
  const width = Math.min(maximum, Math.max(minimum, widths[index] + deltaMm))
  return columns.map((entry, columnIndex) => {
    let resolvedWidth = widths[columnIndex]
    if (columnIndex === index) {
      resolvedWidth = width
    } else if (columnIndex === nextIndex) {
      resolvedWidth = total - width
    }
    return { ...entry, width: round(resolvedWidth, 2), widthMode: 'fixed' }
  })
}
