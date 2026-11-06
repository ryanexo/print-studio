/**
 * 表格布局求值引擎：列宽、合并、行高、单元格文本、汇总值、跨页切块。
 * 全部为纯函数：画布预览、HTML 输出、PDF 输出、文档展开共用同一份结果，
 * 保证三处渲染一致。
 */

import { formatValue } from '@/core/data-context'
import { round } from '@/core/units'
import { trans } from '@/locales/runtime'

import type {
  TableBorderStyle,
  TableCellMerge,
  TableCellOverride,
  TableColumn,
  TableProps,
} from './table-style'

import {
  resolveHeaderHeightMm,
  resolveRowHeightMm,
} from './table-style'

/* ------------------------------------------------------------------ */
/* 列宽                                                                */
/* ------------------------------------------------------------------ */

function positiveWidth(column: TableColumn): number {
  return column.width > 0 ? column.width : 1
}

/**
 * 解析各列实际宽度（mm）：fixed 直接取值、percent 按元素宽度换算、
 * weight 分摊剩余宽度；min/max 钳制对所有模式生效。
 */
export function resolveColumnWidthsMm(
  props: TableProps,
  elementWidthMm: number,
): number[] {
  const columns = Array.isArray(props.columns) ? props.columns : []
  const resolved = columns.map(function (column) {
    const width = column.width > 0 ? column.width : 1
    if (column.widthMode === 'fixed') {
      return width
    }
    if (column.widthMode === 'percent') {
      return (elementWidthMm * width) / 100
    }
    return null
  })
  const fixedSum = resolved.reduce(function (sum: number, width) {
    return sum + (width ?? 0)
  }, 0)
  const remaining = Math.max(0, elementWidthMm - fixedSum)
  const weightTotal =
    columns.reduce(function (sum: number, column, index) {
      return sum + (resolved[index] === null ? positiveWidth(column) : 0)
    }, 0) || 1
  return columns.map(function (column, index) {
    const self = resolved[index]
    const base = self ?? (remaining * (positiveWidth(column) / weightTotal))
    let width = base
    if ((column.minWidthMm ?? 0) > 0) {
      width = Math.max(width, column.minWidthMm as number)
    }
    if ((column.maxWidthMm ?? 0) > 0) {
      width = Math.min(width, column.maxWidthMm as number)
    }
    return Math.max(0.1, width)
  })}

/* ------------------------------------------------------------------ */
/* 合并                                                                */
/* ------------------------------------------------------------------ */

export interface TableMergeSpan {
  colspan: number
  rowspan: number
}

export interface TableMergeMap {
  /** 被合并覆盖的非锚点单元格 key（`row:col`） */
  covered: Set<string>
  /** 锚点 key → 跨度 */
  spans: Map<string, TableMergeSpan>
}

export function mergeKey(row: number, col: number): string {
  return `${row}:${col}`
}

/**
 * 合并地图：静态手动合并（props.merges）+ 动态按值合并（列开启 mergeSame 时，
 * 相邻行同值纵向合并；空值不参与合并）。动态合并跳过静态合并已覆盖的区域。
 */
export function computeMergeMap(
  columns: TableColumn[],
  rows: string[][],
  merges: TableCellMerge[] | undefined,
): TableMergeMap {
  const spans = new Map<string, TableMergeSpan>()
  const covered = new Set<string>()
  const colCount = Math.max(1, columns.length)
  const rowCount = rows.length

  function addSpan(
    row: number,
    col: number,
    colspan: number,
    rowspan: number,
  ): void {
    const colSpan = Math.max(1, Math.trunc(colspan))
    const rowSpan = Math.max(1, Math.trunc(rowspan))
    if (row < 0 || col < 0 || row >= rowCount || col >= colCount) {
      return
    }
    const endCol = Math.min(colCount, col + colSpan)
    const endRow = Math.min(rowCount, row + rowSpan)
    if (endCol - col <= 1 && endRow - row <= 1) {
      return
    }
    spans.set(mergeKey(row, col), {
      colspan: endCol - col,
      rowspan: endRow - row,
    })
    for (let r = row; r < endRow; r++) {
      for (let c = col; c < endCol; c++) {
        if (r !== row || c !== col) {
          covered.add(mergeKey(r, c))
        }
      }
    }
  }

  for (const merge of Array.isArray(merges) ? merges : []) {
    addSpan(merge.row, merge.col, merge.colspan, merge.rowspan)
  }

  columns.forEach(function (column, col) {
    if (!column.mergeSame || col >= colCount) {
      return
    }
    let runStart = 0
    const closeRun = function (startRow: number, endExclusive: number): void {
      const length = endExclusive - startRow
      if (length <= 1) {
        return
      }
      // 静态合并覆盖的行不参与动态合并
      for (let r = startRow; r < endExclusive; r++) {
        if (covered.has(mergeKey(r, col))) {
          return
        }
      }
      addSpan(startRow, col, 1, length)
    }
    for (let row = 1; row < rowCount; row++) {
      const previous = rows[row - 1][col] ?? ''
      const current = rows[row][col] ?? ''
      const mergeable =
        previous !== '' &&
        current !== '' &&
        previous === current &&
        !covered.has(mergeKey(row, col)) &&
        !covered.has(mergeKey(row - 1, col))
      if (!mergeable) {
        closeRun(runStart, row)
        runStart = row
      }
    }
    closeRun(runStart, rowCount)
  })

  return { covered, spans }
}

/* ------------------------------------------------------------------ */
/* 单元格文本与汇总值                                                    */
/* ------------------------------------------------------------------ */

/** 单元格文本：空值回退（列级 nullText → 表级 nullText → 空串）+ 列格式化 */
export function resolveCellText(
  value: unknown,
  column: TableColumn | undefined,
  props: TableProps,
): string {
  const isEmpty = value === undefined || value === null || value === ''
  if (isEmpty) {
    return column?.nullText ?? props.nullText ?? ''
  }
  const format = column?.format
  if (!format || format.type === 'none') {
    return String(value)
  }
  const args: string[] = []
  if (format.type === 'date') {
    args.push(format.pattern || 'yyyy-MM-dd')
  } else if (format.digits !== undefined) {
    args.push(String(format.digits))
  }
  return formatValue(value, format.type, args)
}

function parseNumeric(value: unknown): number {
  const num = Number(String(value ?? '').replaceAll(',', ''))
  return Number.isFinite(num) ? num : 0
}

function formatTotal(total: number, column: TableColumn | undefined): string {
  const format = column?.format
  if (format && (format.type === 'currency' || format.type === 'number' || format.type === 'thousand')) {
    const args: string[] = []
    if (format.type === 'currency' && format.digits !== undefined) {
      args.push('¥', String(format.digits))
    } else if (format.digits !== undefined) {
      args.push(String(format.digits))
    }
    return formatValue(total, format.type, args)
  }
  return String(Number(total.toFixed(4)))
}

/** 汇总行各列文本：sum 求数值和 / text 自定义文本；无任何配置时首列显示"合计" */
export function resolveSummaryValues(
  props: TableProps,
  rows: string[][],
): string[] {
  const columns = Array.isArray(props.columns) ? props.columns : []
  const config = props.summary?.columns ?? {}
  const hasConfig = Object.values(config).some(function (entry) {
    return entry.type !== 'none'
  })
  return columns.map(function (column, col) {
    const entry = config[String(col)]
    if (entry?.type === 'sum') {
      const total = rows.reduce(function (sum, row) {
        return sum + parseNumeric(row[col])
      }, 0)
      return formatTotal(total, column)
    }
    if (entry?.type === 'text') {
      return entry.text ?? ''
    }
    if (col === 0 && !hasConfig) {
      return trans('elements.tableElement.summaryDefaultLabel')
    }
    return ''
  })
}

/* ------------------------------------------------------------------ */
/* 布局描述（三处渲染共用的单一事实）                                     */
/* ------------------------------------------------------------------ */

export interface TableEdgeSet {
  bottom: null | TableBorderStyle
  left: null | TableBorderStyle
  right: null | TableBorderStyle
  top: null | TableBorderStyle
}

export type TableRowKind = 'body' | 'header' | 'summary'

export interface TableLayoutCell {
  col: number
  colSpan: number
  column: TableColumn
  edges: TableEdgeSet
  kind: TableRowKind
  override?: TableCellOverride
  row: number
  rowSpan: number
  /** body 行的源数据行索引（斑马纹 / cellOverrides key）；其余为 -1 */
  sourceRowIndex: number
  text: string
}

export interface TableLayoutRow {
  cells: TableLayoutCell[]
  heightMm: number
  kind: TableRowKind
  /** body 行对应的源数据行索引（斑马纹 / cellOverrides key）；其余为 -1 */
  sourceRowIndex: number
}

export interface TableLayout {
  colWidthsMm: number[]
  heightMm: number
  rows: TableLayoutRow[]
  widthMm: number
}

export interface TableLayoutOptions {
  elementHeightMm: number
  elementWidthMm: number
  /** 覆盖数据行（分页块）；缺省用 props.rows */
  rows?: string[][]
  showHeader?: boolean
  showSummary?: boolean
}

function hLine(props: TableProps): null | TableBorderStyle {
  const mode = props.borders?.mode ?? 'all'
  return mode === 'all' || mode === 'horizontal' ? props.borders.inner : null
}

function vLine(props: TableProps): null | TableBorderStyle {
  const mode = props.borders?.mode ?? 'all'
  return mode === 'all' || mode === 'vertical' ? props.borders.inner : null
}

function edgeStyle(style: null | TableBorderStyle | undefined): null | TableBorderStyle {
  return style ?? null
}

/** 构建完整表格网格布局：行序 = [表头][汇总(顶部)][数据…][汇总(底部)] */
export function buildTableLayout(
  props: TableProps,
  options: TableLayoutOptions,
): TableLayout {
  const columns = Array.isArray(props.columns) ? props.columns : []
  const rows = options.rows ?? (Array.isArray(props.rows) ? props.rows : [])
  const showHeader = (options.showHeader ?? props.headerVisible !== false) && columns.length > 0
  const showSummary = options.showSummary ?? props.summary?.enabled === true
  const summaryTop = showSummary && props.summary?.position === 'top'
  const summaryBottom = showSummary && !summaryTop

  const colWidths = resolveColumnWidthsMm(props, options.elementWidthMm)
  const widthMm = colWidths.reduce((sum, width) => sum + width, 0)
  const headerHeightMm = showHeader ? resolveHeaderHeightMm(props) : 0
  const summaryHeightMm = showSummary ? resolveRowHeightMm(props) : 0
  const rowHeightMm = resolveRowHeightMm(props)

  // 数据行高：auto 按自然行高；fixed 压缩行高填满定界框（旧版观感）
  const bodyHeightMm =
    props.heightMode === 'auto'
      ? rows.length * rowHeightMm
      : Math.max(0, options.elementHeightMm - headerHeightMm - summaryHeightMm)
  const bodyRowHeightMm =
    rows.length > 0 ? bodyHeightMm / rows.length : bodyHeightMm

  const rowKinds: TableRowKind[] = []
  const rowHeights: number[] = []
  const sourceIndexes: number[] = []
  if (showHeader) {
    rowKinds.push('header')
    rowHeights.push(headerHeightMm)
    sourceIndexes.push(-1)
  }
  if (summaryTop) {
    rowKinds.push('summary')
    rowHeights.push(summaryHeightMm)
    sourceIndexes.push(-1)
  }
  rows.forEach(function (_, index) {
    rowKinds.push('body')
    rowHeights.push(Math.max(0.5, bodyRowHeightMm))
    sourceIndexes.push(index)
  })
  if (summaryBottom) {
    rowKinds.push('summary')
    rowHeights.push(summaryHeightMm)
    sourceIndexes.push(-1)
  }

  const mergeMap = computeMergeMap(columns, rows, props.merges)
  // 汇总值：分页块携带派生值（末页全量合计 / 每页小计），否则按当前行集求值
  const summaryValues = showSummary
    ? props.summary?.values ?? resolveSummaryValues(props, rows)
    : []
  const rowCount = rowKinds.length
  const colCount = columns.length

  const gridRows: TableLayoutRow[] = rowKinds.map(function (kind, row) {
    const cells: TableLayoutCell[] = []
    for (let col = 0; col < colCount; col++) {
      const column = columns[col]
      const span = kind === 'body' ? mergeMap.spans.get(mergeKey(row - (showHeader ? 1 : 0) - (summaryTop ? 1 : 0), col)) : undefined
      const bodyIndex = row - (showHeader ? 1 : 0) - (summaryTop ? 1 : 0)
      const rowSpan = span?.rowspan ?? 1
      const colSpan = span?.colspan ?? 1
      const rowEnd = row + rowSpan - 1
      const colEnd = col + colSpan - 1
      const isCovered = kind === 'body' && mergeMap.covered.has(mergeKey(bodyIndex, col))
      if (isCovered) {
        continue
      }
      let text: string
      if (kind === 'header') {
        text = column.title ?? ''
      } else if (kind === 'summary') {
        text = summaryValues[col] ?? ''
      } else {
        text = resolveCellText(rows[bodyIndex]?.[col], column, props)
      }
      let override: TableCellOverride | undefined
      if (kind === 'summary') {
        override = props.summary?.style
      } else if (kind === 'body') {
        override = props.cellOverrides?.[mergeKey(sourceIndexes[row], col)]
      }
      cells.push({
        col,
        colSpan,
        column,
        edges: resolveCellEdges(props, rowKinds, row, rowEnd, col, colEnd, rowCount, colCount),
        kind,
        override,
        row,
        rowSpan,
        sourceRowIndex: sourceIndexes[row],
        text,
      })
    }
    return {
      cells,
      heightMm: round(rowHeights[row], 3),
      kind,
      sourceRowIndex: sourceIndexes[row],
    }
  })

  return {
    colWidthsMm: colWidths.map(function (width) {
      return round(width, 3)
    }),
    heightMm: round(rowHeights.reduce((sum, height) => sum + height, 0), 3),
    rows: gridRows,
    widthMm: round(widthMm, 3),
  }
}

function resolveCellEdges(
  props: TableProps,
  rowKinds: TableRowKind[],
  row: number,
  rowEnd: number,
  col: number,
  colEnd: number,
  rowCount: number,
  colCount: number,
): TableEdgeSet {
  const borders = props.borders
  const outer = borders?.outer
  const headerBottom = borders?.headerBottom
  const bottomRow = rowKinds[rowEnd]
  let top: null | TableBorderStyle
  if (row === 0) {
    top = edgeStyle(borders.top ?? outer)
  } else if (rowKinds[row - 1] === 'header') {
    top = edgeStyle(headerBottom ?? hLine(props))
  } else {
    top = hLine(props)
  }
  let bottom: null | TableBorderStyle
  if (rowEnd === rowCount - 1) {
    bottom = edgeStyle(borders.bottom ?? outer)
  } else if (bottomRow === 'header') {
    bottom = edgeStyle(headerBottom ?? hLine(props))
  } else {
    bottom = hLine(props)
  }
  const left =
    col === 0 ? edgeStyle(borders.left ?? outer) : vLine(props)
  const right =
    colEnd === colCount - 1
      ? edgeStyle(borders.right ?? outer)
      : vLine(props)
  return { bottom, left, right, top }
}

/* ------------------------------------------------------------------ */
/* 跨页切块                                                            */
/* ------------------------------------------------------------------ */

export interface TableChunk {
  heightMm: number
  rows: string[][]
  showHeader: boolean
  showSummary: boolean
}

function blankRows(count: number, colCount: number): string[][] {
  return Array.from({ length: Math.max(0, count) }, function () {
    return Array.from({ length: colCount }, function () {
      return ''
    })
  })
}

/**
 * 按可用页高切块：仅 auto 高度 + 允许跨页时生效，否则返回 null（整表单块）。
 * rowsPerPage 优先于高度推算容量（固定行数 / 指定行后分页）；
 * 空白补行把每块补齐到固定行数；汇总行按 scope 挂载。
 */
export function splitTableChunks(
  props: TableProps,
  availableHeightMm: number,
): null | TableChunk[] {
  if (props.heightMode !== 'auto' || props.pagination?.crossPage === false) {
    return null
  }
  const rows = Array.isArray(props.rows) ? props.rows : []
  const columns = Array.isArray(props.columns) ? props.columns : []
  const summaryEnabled = props.summary?.enabled === true
  const rowHeightMm = resolveRowHeightMm(props)
  const headerHeightMm = resolveHeaderHeightMm(props)
  const summaryHeightMm = summaryEnabled ? rowHeightMm : 0
  const configuredRows = Math.max(0, Math.trunc(props.pagination?.rowsPerPage ?? 0))
  const capacity =
    configuredRows > 0
      ? configuredRows
      : Math.max(
          1,
          Math.floor((availableHeightMm - headerHeightMm - summaryHeightMm) / rowHeightMm),
        )

  const buildChunk = function (
    slice: string[][],
    isFirst: boolean,
    isLast: boolean,
  ): TableChunk {
    const fill =
      configuredRows > 0 && props.pagination?.fillEmptyRows === true
        ? configuredRows - slice.length
        : 0
    const padded = fill > 0
      ? [...slice, ...blankRows(fill, columns.length)]
      : slice
    const showHeader =
      props.headerVisible !== false && (isFirst || props.pagination?.repeatHeader !== false)
    const showSummary =
      summaryEnabled &&
      (props.summary?.scope === 'eachPage' || isLast)
    const chunkHeaderHeightMm = showHeader ? headerHeightMm : 0
    return {
      heightMm: round(
        chunkHeaderHeightMm + padded.length * rowHeightMm + (showSummary ? summaryHeightMm : 0),
        3,
      ),
      rows: padded,
      showHeader,
      showSummary,
    }
  }

  if (rows.length <= capacity) {
    const fill =
      configuredRows > 0 && props.pagination?.fillEmptyRows === true
        ? capacity - rows.length
        : 0
    if (fill <= 0) {
      return null
    }
    return [buildChunk(rows, true, true)]
  }

  const chunks: TableChunk[] = []
  for (let start = 0; start < rows.length; start += capacity) {
    chunks.push(
      buildChunk(rows.slice(start, start + capacity), start === 0, start + capacity >= rows.length),
    )
  }
  return chunks
}
