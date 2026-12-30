import { cloneDeep } from 'es-toolkit'

import type { TableCellMerge, TableColumn, TableProps } from './table-style'

import { clamp, round } from '../../core/units'
import {
  MINIMUM_TABLE_COLUMN_WIDTH_MM,
  resolveColumnWidthsMm,
} from './table-layout'

type TableAxis = 'col' | 'row'
export type TableRowArea = 'body' | 'header'
/** 新列的内容定义，宽度由插入操作按最终列数分配。 */
export type TableColumnInput = Pick<TableColumn, 'bind' | 'title'>

/** 暂存静态结构；动态表与快照独立编辑，外观属性继续共享。 */
export function suspendStaticBody(
  props: TableProps,
  widthMm: number,
): TableProps {
  const {
    cellOverrides,
    columns,
    headerMerges,
    headerRows,
    mergeRules,
    merges,
    rows,
    summary,
  } = props
  return {
    ...props,
    cellOverrides: {},
    merges: [],
    rows: [],
    staticBody: cloneDeep({
      cellOverrides,
      columns,
      headerMerges,
      headerRows,
      mergeRules,
      merges,
      rows,
      summaryColumns: summary.columns,
      widthMm,
    }),
  }
}

/** 显式恢复可选表头字段，避免 JSON 省略的键被动态模式的值覆盖。 */
export function restoreStaticBody(table: TableProps): TableProps {
  const { staticBody, ...props } = table
  const restored = { ...props, sourceRows: undefined }
  if (!staticBody) {
    return restored
  }
  const {
    cellOverrides,
    columns,
    headerMerges,
    headerRows,
    mergeRules,
    merges,
    rows,
    summaryColumns,
  } = staticBody
  return {
    ...restored,
    cellOverrides,
    merges,
    rows,
    ...(columns && {
      columns,
      headerMerges,
      headerRows,
      mergeRules,
      summary: {
        ...props.summary,
        columns: summaryColumns ?? {},
        values: undefined,
      },
    }),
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

/** 在指定列索引插入空列，并从已有列的可缩减宽度中为新列腾出空间。 */
export function insertTableColumn(
  props: TableProps,
  elementWidthMm: number,
  title: string,
  index = props.columns.length,
): null | TableProps {
  return insertTableColumns(props, elementWidthMm, [{ title }], index)
}

/** 按最终列数统一计算新列宽度，批量插入只重排一次表格。 */
export function insertTableColumns(
  props: TableProps,
  elementWidthMm: number,
  fields: TableColumnInput[],
  index = props.columns.length,
): null | TableProps {
  if (
    !fields.length ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > props.columns.length
  ) {
    return null
  }
  const order = props.columns.map((_, index) => index)
  order.splice(index, 0, ...fields.map((_, offset) => -1 - offset))
  const width = clamp(
    round(elementWidthMm / order.length, 2),
    MINIMUM_TABLE_COLUMN_WIDTH_MM,
    20,
  )
  const inserted = fields.map<TableColumn>((field) => {
    // 全新结构按权重铺满外框，包括从空表恢复的第一列。
    if (!props.columns.length) {
      return { ...field, width: 1, widthMode: 'weight' }
    }
    return { ...field, width, widthMode: 'fixed' }
  })
  const columns = makeRoomForColumns(props, elementWidthMm, inserted)
  return reindexTableColumns({ ...props, columns }, order, inserted)
}

/** 从各列的可缩减部分按比例腾出空间，保留现有列宽模式与约束。 */
function makeRoomForColumns(
  props: TableProps,
  elementWidthMm: number,
  inserted: TableColumn[],
): TableColumn[] {
  // 权重列会自动分配剩余空间，仅在约束导致溢出时重算已有列的设置。
  const candidate = { ...props, columns: [...props.columns, ...inserted] }
  const totalWidth = resolveColumnWidthsMm(candidate, elementWidthMm).reduce(
    (sum, width) => sum + width,
    0,
  )
  if (round(totalWidth - elementWidthMm, 6) <= 0) {
    return props.columns
  }
  const newWidthMm = inserted.reduce((sum, column) => sum + column.width, 0)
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
 * 负数 -1、-2 等依次指向 insertedColumns 中的新列；合并无法映射时返回 null。
 *
 * @param order - 新列位次 → 旧列索引的映射。
 */
export function reindexTableColumns(
  props: TableProps,
  order: number[],
  insertedColumns: TableColumn[] = [],
): null | TableProps {
  const headerMerges = remapTableMerges(props.headerMerges ?? [], order)
  const merges = remapTableMerges(props.merges ?? [], order)
  const inactive = props.staticBody?.columns ? undefined : props.staticBody
  const inactiveMerges = remapTableMerges(inactive?.merges ?? [], order)
  if (!headerMerges || !merges || !inactiveMerges) {
    return null
  }
  function reorderRows(rows: string[][]): string[][] {
    return rows.map((row) => order.map((index) => row[index] ?? ''))
  }
  const columns = order.map((index) => {
    const column = props.columns[index] ?? insertedColumns[-1 - index]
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
    headerRows: props.headerRows?.map((row, rowIndex) => {
      return order.map((index, newIndex) => {
        if (rowIndex === 0 && index < 0 && columns[newIndex].bind) {
          return columns[newIndex].title
        }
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

/** 合并列宽约束和拖拽下限，允许已经小于拖拽下限的列保持原宽。 */
function columnResizeLimits(
  column: TableColumn,
  initial: number,
  minimumWidthMm: number,
) {
  const maximum = column.maxWidthMm ?? 0
  return {
    maximum: maximum > 0 ? maximum : Infinity,
    minimum: Math.max(
      Math.min(initial, Math.max(0.2, minimumWidthMm)),
      column.minWidthMm ?? 0,
    ),
  }
}

/** 固定参与拖拽的列和其他权重列，保留未参与拖拽的固定列和百分比列。 */
function applyResizedWidths(
  columns: TableColumn[],
  widths: number[],
  changed: ReadonlyMap<number, number>,
): TableColumn[] {
  return columns.map((column, index) => {
    const width = changed.get(index)
    if (width !== undefined) {
      return { ...column, width, widthMode: 'fixed' }
    }
    if (column.widthMode === 'fixed' || column.widthMode === 'percent') {
      return column
    }
    return { ...column, width: widths[index], widthMode: 'fixed' }
  })
}

/** 限制拖拽结果，并在有效移动时将列宽吸附到百分之一毫米。 */
function resizedWidth(
  initial: number,
  deltaMm: number,
  minimum: number,
  maximum: number,
): number {
  if (!deltaMm || !Number.isFinite(deltaMm) || maximum < minimum) {
    return initial
  }
  const target = clamp(initial + deltaMm, minimum, maximum)
  if (target === initial) {
    return initial
  }
  return clamp(round(target, 2), minimum, maximum)
}

/** 拖动列间分隔线：按相邻列的宽度约束调整两列，保持两列总宽不变。 */
export function resizeTableColumnPair(
  columns: TableColumn[],
  widths: number[],
  index: number,
  deltaMm: number,
  minimumWidthMm = 0.2,
): TableColumn[] {
  const nextIndex = index + 1
  const initial = widths[index]
  const total = initial + widths[nextIndex]
  const column = columns[index]
  const next = columns[nextIndex]
  if (!column || !next || !Number.isFinite(total)) {
    return columns
  }
  const currentLimits = columnResizeLimits(column, initial, minimumWidthMm)
  const nextLimits = columnResizeLimits(next, widths[nextIndex], minimumWidthMm)
  const width = resizedWidth(
    initial,
    deltaMm,
    Math.max(currentLimits.minimum, total - nextLimits.maximum),
    Math.min(currentLimits.maximum, total - nextLimits.minimum),
  )
  if (width === initial) {
    return columns
  }
  return applyResizedWidths(
    columns,
    widths,
    new Map([
      [index, width],
      [nextIndex, total - width],
    ]),
  )
}

/** 独立拖动一列或多列，以最先触及限制的列决定共同增量。 */
export function resizeTableColumns(
  columns: TableColumn[],
  widths: number[],
  indices: number[],
  deltaMm: number,
): TableColumn[] {
  let min = -Infinity
  let max = Infinity
  for (const index of indices) {
    const width = widths[index]
    const { maximum, minimum } = columnResizeLimits(columns[index], width, 0.2)
    min = Math.max(min, minimum - width)
    max = Math.min(max, maximum - width)
  }
  const delta = resizedWidth(0, deltaMm, min, max)
  if (!delta || !indices.length) {
    return columns
  }
  const selected = new Set(indices)
  return fixedColumns(
    columns,
    widths.map((width, i) => (selected.has(i) ? width + delta : width)),
  )
}

/** 外框跟随总宽变化时，固定所有列的实际宽度，避免百分比列二次缩放。 */
function fixedColumns(columns: TableColumn[], widths: number[]): TableColumn[] {
  return columns.map((column, index) => {
    return { ...column, width: widths[index], widthMode: 'fixed' }
  })
}

/** 统一指定列的毫米宽度，省略目标时保持所选列总宽等分。约束冲突时整批拒绝。 */
export function equalizeTableColumns(
  columns: TableColumn[],
  widths: number[],
  indices: number[],
  targetMm?: number,
): null | TableColumn[] {
  const selected = new Set(indices)
  const target =
    targetMm ?? indices.reduce((sum, i) => sum + widths[i], 0) / selected.size
  if (
    !Number.isFinite(target) ||
    indices.some((i) => {
      const { maximum, minimum } = columnResizeLimits(
        columns[i],
        widths[i],
        0.2,
      )
      return target < minimum || target > maximum
    })
  ) {
    return null
  }
  const next = widths.map((width, i) => (selected.has(i) ? target : width))
  return next.every((width, i) => width === widths[i])
    ? columns
    : fixedColumns(columns, next)
}

/** 将实际列宽按同一比例缩放；达到上下限的列固定，其余列继续分配空间。 */
export function fitTableColumns(
  columns: TableColumn[],
  widths: number[],
  targetMm: number,
): null | TableColumn[] {
  const limits = columns.map((column, i) =>
    columnResizeLimits(column, widths[i], 0.2),
  )
  const total = widths.reduce((sum, width) => sum + width, 0)
  if (Math.abs(total - targetMm) < 1e-6) {
    return columns
  }
  if (
    !widths.length ||
    !Number.isFinite(targetMm) ||
    limits.reduce((sum, limit) => sum + limit.minimum, 0) > targetMm ||
    limits.reduce((sum, limit) => sum + limit.maximum, 0) < targetMm
  ) {
    return null
  }
  // 没有触及边界时直接按比例换算，避免把二分近似误差写回列宽输入框。
  const scaled = widths.map((width) => (width / total) * targetMm)
  if (
    scaled.every(
      (width, index) =>
        width >= limits[index].minimum && width <= limits[index].maximum,
    )
  ) {
    return fixedColumns(columns, scaled)
  }
  // 约束后的总宽随倍率单调递增，二分求解可同时处理多列触及不同边界。
  let low = 0
  let high = targetMm / Math.min(...widths)
  for (let step = 0; step < 60; step++) {
    const factor = (low + high) / 2
    const next = widths.map((width, i) =>
      clamp(width * factor, limits[i].minimum, limits[i].maximum),
    )
    const sum = next.reduce((a, b) => a + b, 0)
    if (Math.abs(sum - targetMm) < 1e-8) {
      return fixedColumns(columns, next)
    }
    if (sum < targetMm) {
      low = factor
    } else {
      high = factor
    }
  }
  return null
}
