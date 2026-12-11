import type { TableCellMerge, TableColumn, TableProps } from './table-style'

import { round } from '../../core/units'
import {
  MINIMUM_TABLE_COLUMN_WIDTH_MM,
  resolveColumnWidthsMm,
} from './table-layout'

type TableAxis = 'col' | 'row'
export type TableRowArea = 'body' | 'header'

/** 绑定动态数据时只保存原来的静态表体，避免静态合并影响动态明细。 */
export function suspendStaticBody(
  props: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...props,
    cellOverrides: {},
    merges: [],
    rows: [],
    staticBody: {
      cellOverrides: props.cellOverrides ?? {},
      merges: props.merges ?? [],
      rows: props.rows ?? [],
    },
  }
}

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
 * 按新行或列顺序映射手动合并；跨度不连续、减少或锚点改变时返回 null。
 *
 * @param order - 新位次 → 旧索引的映射。
 */
export function remapTableMerges(
  merges: TableCellMerge[],
  order: number[],
  axis: TableAxis = 'col',
): null | TableCellMerge[] {
  const result: TableCellMerge[] = []
  for (const merge of merges) {
    const span = axis === 'row' ? merge.rowspan : merge.colspan
    const start = merge[axis]
    const positions = order.flatMap((oldIndex, newIndex) => {
      if (oldIndex >= start && oldIndex < start + span) {
        return [newIndex]
      }
      return []
    })
    if (
      positions.length !== span ||
      positions[positions.length - 1] - positions[0] + 1 !== span ||
      order[positions[0]] !== start
    ) {
      return null
    }
    result.push({ ...merge, [axis]: positions[0] })
  }
  return result
}

/** 重排同一区域的行和关联坐标；顺序中的 -1 表示插入空行。 */
export function reindexTableRows(
  props: TableProps,
  area: TableRowArea,
  order: number[],
): null | Partial<TableProps> {
  const header = area === 'header'
  const source = header ? tableHeaderRows(props) : props.rows
  const merges = remapTableMerges(
    (header ? props.headerMerges : props.merges) ?? [],
    order,
    'row',
  )
  if (!merges) {
    return null
  }
  const rows = order.map(
    (index) => source[index] ?? props.columns.map(() => ''),
  )
  if (header) {
    return { headerMerges: merges, headerRows: rows }
  }
  return {
    cellOverrides: remapCellOverrides(props, order, 'row'),
    merges,
    rows,
  }
}

/** 删除行；表头合并受保护，表体合并随保留下来的单元格调整。 */
export function removeTableRow(
  props: TableProps,
  area: TableRowArea,
  row: number,
): null | Partial<TableProps> {
  const rows = area === 'header' ? tableHeaderRows(props) : props.rows
  if (!rows[row] || (area === 'header' && rows.length <= 1)) {
    return null
  }
  const order = rows.map((_, index) => index).filter((index) => index !== row)
  if (area === 'header') {
    return reindexTableRows(props, area, order)
  }
  const merges = (props.merges ?? [])
    .flatMap((merge) => {
      if (merge.row === row) {
        return []
      }
      if (merge.row > row) {
        return [{ ...merge, row: merge.row - 1 }]
      }
      if (merge.row + merge.rowspan > row) {
        return [{ ...merge, rowspan: merge.rowspan - 1 }]
      }
      return [merge]
    })
    .filter((merge) => merge.colspan > 1 || merge.rowspan > 1)
  return {
    cellOverrides: remapCellOverrides(props, order, 'row'),
    merges,
    rows: order.map((index) => rows[index]),
  }
}

function remapCellOverrides(
  props: Pick<TableProps, 'cellOverrides'>,
  order: number[],
  axis: TableAxis,
): NonNullable<TableProps['cellOverrides']> {
  const newIndices = new Map(order.map((old, index) => [old, index]))
  const cellOverrides: TableProps['cellOverrides'] = {}
  for (const [key, value] of Object.entries(props.cellOverrides ?? {})) {
    const [row, col] = key.split(':').map(Number)
    const mapped = newIndices.get(axis === 'row' ? row : col)
    if (mapped !== undefined) {
      const newKey = axis === 'row' ? `${mapped}:${col}` : `${row}:${mapped}`
      cellOverrides[newKey] = { ...value }
    }
  }
  return cellOverrides
}

/** 在表尾添加列。按权重分配不足时，在已有列的宽度约束内为新列腾出空间。 */
export function appendTableColumn(
  props: TableProps,
  elementWidthMm: number,
  title: string,
): null | TableProps {
  const order = [...props.columns.map((_, index) => index), -1]
  const column: TableColumn = { title, width: 1 }
  const evenWidth = elementWidthMm / order.length
  const appended = { ...props, columns: [...props.columns, column] }
  const initialWidth =
    resolveColumnWidthsMm(appended, elementWidthMm).at(-1) ?? 0
  if (initialWidth >= evenWidth / 2) {
    return reindexTableColumns(props, order, column)
  }

  const width = Math.max(MINIMUM_TABLE_COLUMN_WIDTH_MM, round(evenWidth, 2))
  const columns = makeRoomForColumn(props, elementWidthMm, width)
  return reindexTableColumns({ ...props, columns }, order, {
    ...column,
    width,
    widthMode: 'fixed',
  })
}

/** 从各列的可缩减部分按比例腾出空间，保留现有列宽模式与约束。 */
function makeRoomForColumn(
  props: TableProps,
  elementWidthMm: number,
  newWidthMm: number,
): TableColumn[] {
  const widths = resolveColumnWidthsMm(props, elementWidthMm)
  const needed =
    widths.reduce((sum, width) => sum + width, newWidthMm) - elementWidthMm
  const shrinkable = props.columns.map((column, index) => {
    const minimum = Math.max(
      MINIMUM_TABLE_COLUMN_WIDTH_MM,
      column.minWidthMm ?? 0,
    )
    return Math.max(0, widths[index] - minimum)
  })
  const total = shrinkable.reduce((sum, width) => sum + width, 0)
  if (needed <= 0 || total <= 0) {
    return props.columns
  }

  const fraction = Math.min(1, needed / total)
  return props.columns.map((column, index) => {
    const widthMm = widths[index] - fraction * shrinkable[index]
    const width =
      column.widthMode === 'percent'
        ? (widthMm / elementWidthMm) * 100
        : widthMm
    return { ...column, width }
  })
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
  const inactive = props.staticBody
  const inactiveMerges = remapTableMerges(inactive?.merges ?? [], order)
  if (!headerMerges || !merges || !inactiveMerges) {
    return null
  }
  function reorderRows(rows: string[][]): string[][] {
    return rows.map((row) => order.map((index) => row[index] ?? ''))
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
  return {
    ...props,
    ...(inactive
      ? {
          staticBody: {
            cellOverrides: remapCellOverrides(inactive, order, 'col'),
            merges: inactiveMerges,
            rows: reorderRows(inactive.rows),
          },
        }
      : {}),
    cellOverrides: remapCellOverrides(props, order, 'col'),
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
    rows: reorderRows(props.rows),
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
