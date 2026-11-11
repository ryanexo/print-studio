/**
 * 表格布局求值引擎：列宽、合并、行高、单元格文本、汇总值、跨页切块。
 * 画布预览、HTML 输出、PDF 输出、文档展开共用同一份结果，
 * 保证三处渲染一致。
 */

import { formatValue } from '@/core/data-context'
import { PX_PER_MM, round } from '@/core/units'
import { trans } from '@/locales/runtime'

import type {
  TableBorderStyle,
  TableCellMerge,
  TableCellOverride,
  TableColumn,
  TableProps,
} from './table-style'

import { renderTableLayoutHtml } from './table-html'
import { resolveTableMerges, sliceTableMerges } from './table-merges'
import {
  resolveHeaderHeightMm,
  resolveRowHeightMm,
  resolveSummaryHeightMm,
  resolveTableBorderHeightMm,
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
  const resolved = columns.map((column) => {
    const width = column.width > 0 ? column.width : 1
    if (column.widthMode === 'fixed') {
      return width
    }
    if (column.widthMode === 'percent') {
      return (elementWidthMm * width) / 100
    }
    return null
  })
  const fixedSum = resolved.reduce((sum: number, width) => {
    return sum + (width ?? 0)
  }, 0)
  const hasWeightedColumns = resolved.some((width) => width === null)
  const fixedScale =
    !hasWeightedColumns && fixedSum > 0 && fixedSum < elementWidthMm * 0.5
      ? elementWidthMm / fixedSum
      : 1
  const remaining = Math.max(0, elementWidthMm - fixedSum)
  const weightTotal =
    columns.reduce((sum: number, column, index) => {
      return sum + (resolved[index] === null ? positiveWidth(column) : 0)
    }, 0) || 1
  return columns.map((column, index) => {
    const self = resolved[index]
    const base =
      self === null
        ? remaining * (positiveWidth(column) / weightTotal)
        : self * fixedScale
    let width = base
    if ((column.minWidthMm ?? 0) > 0) {
      width = Math.max(width, column.minWidthMm as number)
    }
    if ((column.maxWidthMm ?? 0) > 0) {
      width = Math.min(width, column.maxWidthMm as number)
    }
    return Math.max(0.1, width)
  })
}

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
 * 合并地图由统一规则求值结果生成。
 */
export function computeMergeMap(
  columns: TableColumn[],
  rows: string[][],
  merges: TableCellMerge[] | undefined,
): TableMergeMap {
  const spans = new Map<string, TableMergeSpan>()
  const covered = new Set<string>()
  const resolved = resolveTableMerges({ columns, merges, rows } as TableProps)
  for (const merge of resolved) {
    spans.set(mergeKey(merge.row, merge.col), {
      colspan: merge.colspan,
      rowspan: merge.rowspan,
    })
    for (let row = merge.row; row < merge.row + merge.rowspan; row++) {
      for (let col = merge.col; col < merge.col + merge.colspan; col++) {
        if (row !== merge.row || col !== merge.col) {
          covered.add(mergeKey(row, col))
        }
      }
    }
  }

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
  if (
    format &&
    (format.type === 'currency' ||
      format.type === 'number' ||
      format.type === 'thousand')
  ) {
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
  const hasConfig = Object.values(config).some((entry) => {
    return entry.type !== 'none'
  })
  return columns.map((column, col) => {
    const entry = config[String(col)]
    if (entry?.type === 'sum') {
      const total = rows.reduce((sum, row) => {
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

function edgeStyle(
  style: null | TableBorderStyle | undefined,
): null | TableBorderStyle {
  return style ?? null
}

/** 构建完整表格网格布局：行序 = [表头][汇总(顶部)][数据…][汇总(底部)] */
export function buildTableLayout(
  props: TableProps,
  options: TableLayoutOptions,
): TableLayout {
  const columns = Array.isArray(props.columns) ? props.columns : []
  const rows = options.rows ?? (Array.isArray(props.rows) ? props.rows : [])
  const showHeader =
    (options.showHeader ?? props.headerVisible !== false) && columns.length > 0
  const showSummary = options.showSummary ?? props.summary?.enabled === true
  const summaryTop = showSummary && props.summary?.position === 'top'
  const summaryBottom = showSummary && !summaryTop

  const colWidths = resolveColumnWidthsMm(props, options.elementWidthMm)
  const widthMm = colWidths.reduce((sum, width) => sum + width, 0)
  const headerHeightMm = showHeader ? resolveHeaderHeightMm(props) : 0
  const summaryHeightMm = showSummary ? resolveSummaryHeightMm(props) : 0
  const rowHeightMm = resolveRowHeightMm(props)
  const headerRows = props.headerRows?.length
    ? props.headerRows
    : [
        columns.map((column) => {
          return column.title
        }),
      ]
  const headerCount = showHeader ? headerRows.length : 0

  // 数据行高：auto 按自然行高；fixed 压缩行高填满定界框（旧版观感）
  const bodyHeightMm =
    props.heightMode === 'auto'
      ? rows.length * rowHeightMm
      : Math.max(
          0,
          options.elementHeightMm -
            headerHeightMm -
            summaryHeightMm -
            resolveTableBorderHeightMm(props),
        )
  const bodyRowHeightMm =
    rows.length > 0 ? bodyHeightMm / rows.length : bodyHeightMm

  const rowKinds: TableRowKind[] = []
  const rowHeights: number[] = []
  const sourceIndexes: number[] = []
  for (let headerIndex = 0; headerIndex < headerCount; headerIndex++) {
    rowKinds.push('header')
    rowHeights.push(headerHeightMm / headerCount)
    sourceIndexes.push(-1)
  }
  if (summaryTop) {
    rowKinds.push('summary')
    rowHeights.push(summaryHeightMm)
    sourceIndexes.push(-1)
  }
  rows.forEach((_, index) => {
    rowKinds.push('body')
    rowHeights.push(Math.max(0.5, bodyRowHeightMm))
    sourceIndexes.push(index + (props.rowOffset ?? 0))
  })
  if (summaryBottom) {
    rowKinds.push('summary')
    rowHeights.push(summaryHeightMm)
    sourceIndexes.push(-1)
  }

  const mergeMap = computeMergeMap(
    columns.map((column) => {
      return { ...column, mergeSame: false }
    }),
    rows,
    resolveTableMerges({ ...props, rows }),
  )
  const headerMap = computeMergeMap(
    columns.map((column) => {
      return { ...column, mergeSame: false }
    }),
    headerRows,
    props.headerMerges,
  )
  // 汇总值：分页块携带派生值（末页全量合计 / 每页小计），否则按当前行集求值
  const summaryValues = showSummary
    ? (props.summary?.values ?? resolveSummaryValues(props, rows))
    : []
  const rowCount = rowKinds.length
  const colCount = columns.length

  const gridRows: TableLayoutRow[] = rowKinds.map((kind, row) => {
    const cells: TableLayoutCell[] = []
    for (let col = 0; col < colCount; col++) {
      const column = columns[col]
      const bodyIndex = row - headerCount - (summaryTop ? 1 : 0)
      let span: TableMergeSpan | undefined
      if (kind === 'body') {
        span = mergeMap.spans.get(mergeKey(bodyIndex, col))
      } else if (kind === 'header') {
        span = headerMap.spans.get(mergeKey(row, col))
      }
      const rowSpan = span?.rowspan ?? 1
      const colSpan = span?.colspan ?? 1
      const rowEnd = row + rowSpan - 1
      const colEnd = col + colSpan - 1
      const isCovered =
        (kind === 'body' && mergeMap.covered.has(mergeKey(bodyIndex, col))) ||
        (kind === 'header' && headerMap.covered.has(mergeKey(row, col)))
      if (isCovered) {
        continue
      }
      let text: string
      if (kind === 'header') {
        text = headerRows[row]?.[col] ?? ''
      } else if (kind === 'summary') {
        text = summaryValues[col] ?? ''
      } else {
        text = resolveCellText(rows[bodyIndex]?.[col], column, props)
      }
      let override: TableCellOverride | undefined
      if (kind === 'summary') {
        override = {
          ...props.summary?.style,
          ...Object.fromEntries(
            Object.entries(
              props.summary?.columns[String(col)]?.style ?? {},
            ).filter(([, value]) => value !== undefined),
          ),
        }
      } else if (kind === 'body') {
        override = props.cellOverrides?.[mergeKey(sourceIndexes[row], col)]
      }
      cells.push({
        col,
        colSpan,
        column,
        edges: resolveCellEdges(
          props,
          rowKinds,
          row,
          rowEnd,
          col,
          colEnd,
          rowCount,
          colCount,
        ),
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
      heightMm: rowHeights[row],
      kind,
      sourceRowIndex: sourceIndexes[row],
    }
  })

  const layout: TableLayout = {
    colWidthsMm: colWidths.map((width) => {
      return round(width, 3)
    }),
    heightMm: round(
      rowHeights.reduce((sum, height) => sum + height, 0) +
        resolveTableBorderHeightMm(props),
      3,
    ),
    rows: gridRows,
    widthMm: round(widthMm, 3),
  }
  measureTableLayout(props, options, layout)

  const fill = props.heightFill
  if (props.heightMode === 'auto' && fill) {
    const bodyRows = layout.rows.filter((row) => row.kind === 'body')
    const row = bodyRows[fill.bodyRow]
    const remainingHeightMm = fill.minHeightMm - layout.heightMm

    if (row && remainingHeightMm > 0) {
      row.heightMm += remainingHeightMm
      layout.heightMm = fill.minHeightMm
      measureTableLayout(props, options, layout)
    }
  }

  return layout
}

/** 用与输出相同的表格结构测量换行、样式继承和合并后的实际行高。 */
function measureTableLayout(
  props: TableProps,
  options: TableLayoutOptions,
  layout: TableLayout,
): void {
  if (typeof document === 'undefined' || !document.body) {
    return
  }
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-100000px;top:0;visibility:hidden;width:${options.elementWidthMm * PX_PER_MM}px;height:${options.elementHeightMm * PX_PER_MM}px`
  host.innerHTML = renderTableLayoutHtml(props, options, layout)
  document.body.appendChild(host)
  try {
    const table = host.querySelector('table')
    if (!table) {
      throw new Error('Table layout did not produce a table')
    }
    const height = table.getBoundingClientRect().height / PX_PER_MM
    if (height <= 0) {
      return
    }
    Array.from(table.rows).forEach((row, index) => {
      layout.rows[index].heightMm =
        row.getBoundingClientRect().height / PX_PER_MM
    })
    layout.heightMm = Math.ceil(height * 1000) / 1000
  } finally {
    host.remove()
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
  const kind = rowKinds[row]
  const region = kind === 'header' ? props.headerBorders : undefined
  const regionBorders = kind === 'summary' ? props.summary.borders : region
  if (regionBorders) {
    const regionProps = { ...props, borders: regionBorders }
    const firstInRegion = row === 0 || rowKinds[row - 1] !== kind
    const lastInRegion =
      rowEnd === rowCount - 1 || rowKinds[rowEnd + 1] !== kind
    const outer = regionBorders.outer
    return {
      bottom: lastInRegion
        ? edgeStyle(regionBorders.bottom ?? outer)
        : hLine(regionProps),
      left:
        col === 0 ? edgeStyle(regionBorders.left ?? outer) : vLine(regionProps),
      right:
        colEnd === colCount - 1
          ? edgeStyle(regionBorders.right ?? outer)
          : vLine(regionProps),
      top: firstInRegion
        ? edgeStyle(regionBorders.top ?? outer)
        : hLine(regionProps),
    }
  }
  const borders = props.borders
  const outer = borders?.outer
  const headerBottom = borders?.headerBottom
  const bottomRow = rowKinds[rowEnd]
  let top: null | TableBorderStyle
  if (row === 0) {
    top = edgeStyle(borders.top ?? outer)
  } else if (rowKinds[row - 1] === 'header' && rowKinds[row] !== 'header') {
    top = edgeStyle(headerBottom ?? hLine(props))
  } else {
    top = hLine(props)
  }
  let bottom: null | TableBorderStyle
  if (rowEnd === rowCount - 1) {
    bottom = edgeStyle(borders.bottom ?? outer)
  } else if (bottomRow === 'header' && rowKinds[rowEnd + 1] !== 'header') {
    bottom = edgeStyle(headerBottom ?? hLine(props))
  } else {
    bottom = hLine(props)
  }
  const left = col === 0 ? edgeStyle(borders.left ?? outer) : vLine(props)
  const right =
    colEnd === colCount - 1 ? edgeStyle(borders.right ?? outer) : vLine(props)
  const previousKind = rowKinds[row - 1]
  let previousBorders
  if (previousKind === 'header') {
    previousBorders = props.headerBorders
  } else if (previousKind === 'summary') {
    previousBorders = props.summary.borders
  }
  const nextBorders =
    rowKinds[rowEnd + 1] === 'summary' ? props.summary.borders : undefined
  if (previousBorders) {
    top = edgeStyle(previousBorders.bottom ?? previousBorders.outer)
  }
  if (nextBorders) {
    bottom = edgeStyle(nextBorders.top ?? nextBorders.outer)
  }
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
  startRow: number
}

function blankRows(count: number, colCount: number): string[][] {
  return Array.from({ length: Math.max(0, count) }, () => {
    return Array.from({ length: colCount }, () => {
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
  continuationHeightMm = availableHeightMm,
  getAvailableHeight?: (chunkIndex: number) => number,
  elementWidthMm = 120,
): null | TableChunk[] {
  if (props.heightMode !== 'auto' || props.pagination?.crossPage === false) {
    return null
  }
  const rows = Array.isArray(props.rows) ? props.rows : []
  const columns = Array.isArray(props.columns) ? props.columns : []
  const summaryEnabled = props.summary?.enabled === true
  const rowHeightMm = resolveRowHeightMm(props)
  const measured = buildTableLayout(props, {
    elementHeightMm: 0,
    elementWidthMm,
  })
  const bodyHeights = measured.rows
    .filter((row) => row.kind === 'body')
    .map((row) => row.heightMm)
  const headerHeightMm = measured.rows
    .filter((row) => row.kind === 'header')
    .reduce((sum, row) => sum + row.heightMm, 0)
  const summaryHeightMm =
    measured.rows.find((row) => row.kind === 'summary')?.heightMm ?? 0
  function bodyHeight(start: number, count: number): number {
    return bodyHeights
      .slice(start, start + count)
      .reduce((sum, height) => sum + height, 0)
  }
  const borderHeightMm = resolveTableBorderHeightMm(props)
  const configuredRows = Math.max(
    0,
    Math.trunc(
      props.pagination?.fixedRows === false
        ? 0
        : (props.pagination?.rowsPerPage ?? 0),
    ),
  )
  const buildChunk = function (
    slice: string[][],
    isFirst: boolean,
    isLast: boolean,
    startRow: number,
    capacity: number,
  ): TableChunk {
    // 空白补行对两种容量模式一致生效：固定行数补齐到 rowsPerPage；
    // 自动行数补齐到本页高度容量（fillEmptyRows 的容量扩展只在配置行数路径生效过）
    const fill =
      props.pagination?.fillEmptyRows === true && capacity > slice.length
        ? capacity - slice.length
        : 0
    const padded =
      fill > 0 ? [...slice, ...blankRows(fill, columns.length)] : slice
    const showHeader =
      props.headerVisible !== false &&
      (isFirst || props.pagination?.repeatHeader !== false)
    const showSummary =
      summaryEnabled && (props.summary?.scope === 'eachPage' || isLast)
    const chunkHeaderHeightMm = showHeader ? headerHeightMm : 0
    const chunkProps: TableProps = {
      ...props,
      headerVisible: showHeader,
      resolvedMerges: sliceTableMerges(
        resolveTableMerges(props),
        startRow,
        padded.length,
      ),
      rowOffset: (props.rowOffset ?? 0) + startRow,
      rows: padded,
      summary: {
        ...props.summary,
        enabled: showSummary,
        values:
          props.summary?.values ??
          resolveSummaryValues(
            props,
            props.summary.scope === 'eachPage' ? slice : rows,
          ),
      },
    }
    const layout = buildTableLayout(chunkProps, {
      elementHeightMm: 0,
      elementWidthMm,
    })
    return {
      heightMm: Math.max(
        layout.heightMm,
        round(
          chunkHeaderHeightMm +
            bodyHeight(startRow, slice.length) +
            Math.max(0, padded.length - slice.length) * rowHeightMm +
            (showSummary ? summaryHeightMm : 0) +
            borderHeightMm,
          3,
        ),
      ),
      rows: padded,
      showHeader,
      showSummary,
      startRow,
    }
  }

  const chunks: TableChunk[] = []
  let start = 0
  do {
    const isFirst = chunks.length === 0
    const height =
      getAvailableHeight?.(chunks.length) ??
      (isFirst ? availableHeightMm : continuationHeightMm)
    const firstDataChunk = start === 0
    const showHeader =
      props.headerVisible !== false &&
      (firstDataChunk || props.pagination?.repeatHeader !== false)
    const reserved = (showHeader ? headerHeightMm : 0) + borderHeightMm
    const reserveSummary =
      summaryEnabled &&
      (props.summary.scope === 'eachPage' ||
        bodyHeight(start, rows.length - start) + reserved + summaryHeightMm <=
          height)
    const bodyAvailable =
      height - reserved - (reserveSummary ? summaryHeightMm : 0)
    let heightCapacity = 0
    let occupied = 0
    while (start + heightCapacity < rows.length) {
      const next = bodyHeights[start + heightCapacity]
      if (occupied + next > bodyAvailable + 0.000001) {
        break
      }
      occupied += next
      heightCapacity++
    }
    if (props.pagination?.fillEmptyRows) {
      heightCapacity += Math.max(
        0,
        Math.floor((bodyAvailable - occupied) / rowHeightMm),
      )
    }
    if (heightCapacity < 1 && rows.length > start) {
      const nextHeight = getAvailableHeight?.(1) ?? continuationHeightMm
      if (isFirst && nextHeight > height) {
        chunks.push({
          heightMm: 0,
          rows: [],
          showHeader: false,
          showSummary: false,
          startRow: 0,
        })
        continue
      }
    }
    // 页面高度不足时至少保证每页一行，允许溢出而不阻断渲染
    const fitCapacity = Math.max(1, heightCapacity)
    let capacity = Math.max(
      0,
      configuredRows > 0 ? Math.min(configuredRows, fitCapacity) : fitCapacity,
    )
    if (
      summaryEnabled &&
      props.summary.scope === 'lastPage' &&
      rows.length - start <= capacity &&
      !reserveSummary &&
      capacity > 1
    ) {
      capacity = Math.min(capacity - 1, rows.length - start - 1)
    }
    let end = Math.min(rows.length, start + capacity)
    let isLast =
      end >= rows.length &&
      (!summaryEnabled ||
        props.summary.scope === 'eachPage' ||
        bodyHeight(start, end - start) + reserved + summaryHeightMm <=
          height + 0.000001)
    let chunk = buildChunk(
      rows.slice(start, end),
      firstDataChunk,
      isLast,
      start,
      capacity,
    )
    // 切开跨行合并或每页汇总后需要再次测量，容量不能只依赖整表行高。
    while (chunk.heightMm > height + 0.001 && end - start > 1) {
      end--
      capacity = end - start
      isLast = false
      chunk = buildChunk(
        rows.slice(start, end),
        firstDataChunk,
        false,
        start,
        capacity,
      )
    }
    chunks.push(chunk)
    start = end
    if (start >= rows.length && !isLast) {
      const summaryChunk = buildChunk([], false, true, start, 0)
      chunks.push(summaryChunk)
    }
  } while (start < rows.length)
  if (chunks.length === 1 && chunks[0].rows.length === rows.length) {
    return null
  }
  return chunks
}
