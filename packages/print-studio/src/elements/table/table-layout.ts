import type { Decimal } from 'decimal.js'

/**
 * 表格布局求值引擎：列宽、合并、行高、单元格文本、汇总值、跨页切块。
 * 画布预览、HTML 输出、PDF 输出、文档展开共用同一份结果，
 * 保证三处渲染一致。
 */
import type {
  TableBorderStyle,
  TableCellFormat,
  TableCellMerge,
  TableCellOverride,
  TableColumn,
  TableMediaDisplay,
  TableProps,
  TableSummaryPrecision,
} from './table-style'

import {
  formatDecimalDisplay,
  isDecimalDisplayFormat,
} from '../../core/binding-number-formats'
import { formatValue } from '../../core/data-context'
import {
  DEFAULT_DECIMAL_ROUNDING,
  sumDecimalValues,
} from '../../core/decimal-value'
import { DesignerException } from '../../core/errors'
import { drainRenderSteps } from '../../core/render/render-task'
import { renderUnit } from '../../core/render/render-unit'
import { ptToMm, PX_PER_MM, round } from '../../core/units'
import { trans } from '../../locales/runtime'
import { resolveTableCellStyle } from './table-cell-style'
import { fitTableMedia, mediaInsets } from './table-geometry'
import { renderTableLayoutHtml } from './table-html'
import { resolveTableMerges, sliceTableMerges } from './table-merges'
import {
  DEFAULT_TABLE_SUMMARY_DIGITS,
  isVisibleColor,
  resolveHeaderHeightMm,
  resolveRowHeightMm,
  resolveSummaryHeightMm,
  resolveTableBorderHeightMm,
  resolveTableDecimalDisplay,
  TABLE_LINE_HEIGHT,
} from './table-style'
import { reportTableCellFailure, tableCellKey } from './table-warning'

/* ------------------------------------------------------------------ */
/* 列宽                                                                */
/* ------------------------------------------------------------------ */

export const MINIMUM_TABLE_COLUMN_WIDTH_MM = 0.1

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
  const remaining = Math.max(0, elementWidthMm - fixedSum)
  const weightTotal =
    columns.reduce((sum: number, column, index) => {
      return sum + (resolved[index] === null ? positiveWidth(column) : 0)
    }, 0) || 1
  return columns.map((column, index) => {
    const self = resolved[index]
    const base =
      self === null ? remaining * (positiveWidth(column) / weightTotal) : self
    let width = base
    if ((column.minWidthMm ?? 0) > 0) {
      width = Math.max(width, column.minWidthMm as number)
    }
    if ((column.maxWidthMm ?? 0) > 0) {
      width = Math.min(width, column.maxWidthMm as number)
    }
    return Math.max(MINIMUM_TABLE_COLUMN_WIDTH_MM, width)
  })
}

/* ------------------------------------------------------------------ */
/* 合并                                                                */
/* ------------------------------------------------------------------ */

/** 合并锚点单元格的跨度信息。 */
export interface TableMergeSpan {
  /** 横向跨越的列数。 */
  colspan: number
  /** 纵向跨越的行数。 */
  rowspan: number
}

/** 合并查询表：记录合并锚点跨度以及被合并覆盖的非锚点单元格集合。 */
export interface TableMergeMap {
  /** 被合并覆盖的非锚点单元格 key 集合（格式为 `row:col`）。 */
  covered: Set<string>
  /** 合并锚点 key（格式为 `row:col`）到跨度的映射。 */
  spans: Map<string, TableMergeSpan>
}

/** 生成单元格 key（`row:col`）：合并覆盖与单元格样式覆盖共用该格式。 */
export function mergeKey(row: number, col: number): string {
  return `${row}:${col}`
}

/**
 * 由合并求值结果（resolveTableMerges）构建合并地图：
 * spans 记录锚点跨度，covered 记录被合并覆盖的非锚点单元格。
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
  return formatTableValue(value, format)
}

function formatTableValue(
  value: unknown,
  format: TableCellFormat,
  rounding?: Decimal.Rounding,
): string {
  if (format.type === 'date') {
    return formatValue(value, format.type, [format.pattern || 'yyyy-MM-dd'])
  }

  if (isDecimalDisplayFormat(format.type)) {
    return formatDecimalDisplay(
      value,
      format.type,
      resolveTableDecimalDisplay(format.type, format),
      undefined,
      rounding,
    )
  }
  return formatValue(value, format.type)
}

function formatTotal(
  total: Decimal,
  column: TableColumn | undefined,
  precision?: TableSummaryPrecision,
): string {
  const columnFormat = column?.format
  const format =
    columnFormat && isDecimalDisplayFormat(columnFormat.type)
      ? columnFormat
      : undefined
  if (precision) {
    return formatTableValue(
      total,
      {
        maxFractionDigits: precision.digits,
        minFractionDigits: precision.digits,
        type: format?.type ?? 'number',
        useGrouping: format?.useGrouping,
      },
      precision.rounding ?? DEFAULT_DECIMAL_ROUNDING,
    )
  }
  if (format) {
    return formatTableValue(total, format)
  }
  return total
    .toDecimalPlaces(DEFAULT_TABLE_SUMMARY_DIGITS, DEFAULT_DECIMAL_ROUNDING)
    .toString()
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
      const total = sumDecimalValues(rows.map((row) => row[col]))
      return formatTotal(total, column, entry.precision)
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

/** 单元格四边实际绘制的边框样式集合；`null` 表示该边不绘制边框线。 */
export interface TableEdgeSet {
  /** 底部边框样式；`null` 表示不绘制。 */
  bottom: null | TableBorderStyle
  /** 左侧边框样式；`null` 表示不绘制。 */
  left: null | TableBorderStyle
  /** 右侧边框样式；`null` 表示不绘制。 */
  right: null | TableBorderStyle
  /** 顶部边框样式；`null` 表示不绘制。 */
  top: null | TableBorderStyle
}

/** 表格行类型：`'header'` 表头行、`'body'` 表体数据行、`'summary'` 汇总行。 */
export type TableRowKind = 'body' | 'header' | 'summary'

/** 表格布局单元格：包含网格坐标、合并跨度、所属列定义、四边边框与最终文本。 */
export interface TableLayoutCell {
  /** 是否留空（由 `blankCells` 指定或超高恢复触发）；为 `true` 时按占位样式渲染。 */
  blank?: boolean
  /** 单元格所在起始列索引（从 0 开始）。 */
  col: number
  /** 横向跨越的列数。 */
  colSpan: number
  /** 所属列定义。 */
  column: TableColumn
  /** 四边实际绘制的边框样式集合。 */
  edges: TableEdgeSet
  /** 所属行的类型。 */
  kind: TableRowKind
  /** 表体媒体描述和未经文本格式化的绑定值。 */
  media?: { display: TableMediaDisplay; value: string }
  /** 单元格级样式覆盖（汇总行样式或 `cellOverrides`），优先级最高。 */
  override?: TableCellOverride
  /** 单元格在最终布局网格中的起始行索引（从 0 开始）。 */
  row: number
  /** 纵向跨越的行数。 */
  rowSpan: number
  /** 表体行对应的源数据行索引（用于斑马纹与 `cellOverrides` 索引）；表头与汇总行为 `-1`。 */
  sourceRowIndex: number
  /** 单元格最终渲染文本。 */
  text: string
}

/** 表格布局行：包含该行的单元格列表、求值后的行高与行类型。 */
export interface TableLayoutRow {
  /** 该行包含的可见单元格列表（已跳过被合并覆盖的单元格）。 */
  cells: TableLayoutCell[]
  /** 求值后的行高，单位 mm。 */
  heightMm: number
  /** 行类型。 */
  kind: TableRowKind
  /** 表体行对应的源数据行索引（用于斑马纹与 `cellOverrides` 索引）；表头与汇总行为 `-1`。 */
  sourceRowIndex: number
}

/** 完整表格布局结果：包含列宽、总尺寸与行网格，供画布预览、HTML 与 PDF 解析器共用。 */
export interface TableLayout {
  /** 各列实际宽度数组，单位 mm。 */
  colWidthsMm: number[]
  /** 表格总高度，单位 mm。 */
  heightMm: number
  /** 布局行网格，顺序为表头 → 顶部汇总 → 表体数据 → 底部汇总。 */
  rows: TableLayoutRow[]
  /** 各列宽度之和，单位 mm。 */
  widthMm: number
}

/** 表格布局求值选项：指定元素定界框尺寸及可选的输出控制参数。 */
export interface TableLayoutOptions {
  /** 表格元素定界框高度，单位 mm。 */
  elementHeightMm: number
  /** 表格元素定界框宽度，单位 mm。 */
  elementWidthMm: number
  /** 单个单元格允许的最大高度，单位 mm；超出时将该单元格置空以保证分页块可容纳。 */
  maxCellHeightMm?: number
  /** 单元格求值失败或超高置空时的告警回调。 */
  onWarning?: (message: string) => void
  /** 覆盖参与布局的表体数据行（用于分页块）；缺省时使用 `props.rows`。 */
  rows?: string[][]
  /** 设置工作区预览使用的 HTML 视图；不改变排版。 */
  settingsPreview?: 'sample' | 'wireframe'
  /** 是否输出表头；缺省时跟随 `props.headerVisible`。 */
  showHeader?: boolean
  /** 是否输出汇总行；缺省时跟随 `props.summary.enabled`。 */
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

/** 构建含基础行高的表格网格，适用于由浏览器排版自然行高的画布。 */
export function buildTableGrid(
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
  const rowHeightMm = resolveRowHeightMm(props, false)
  const headerRows = props.headerRows?.length
    ? props.headerRows
    : [
        columns.map((column) => {
          return column.title
        }),
      ]
  const headerCount = showHeader ? headerRows.length : 0

  // 数据行高：auto 按自然行高；fixed 压缩行高填满定界框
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
      const cell: TableLayoutCell = {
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
        text: '',
      }
      cell.blank = props.blankCells?.includes(tableCellKey(cell))
      if (!cell.blank) {
        cell.text = renderUnit(
          () => {
            if (kind === 'header') {
              return String(headerRows[row]?.[col] ?? '')
            }
            if (kind === 'summary') {
              return String(summaryValues[col] ?? '')
            }
            const value = rows[bodyIndex]?.[col]
            if (
              props.heightFill?.message &&
              bodyIndex === props.heightFill.bodyRow
            ) {
              return String(value ?? '')
            }
            if (column.display && !column.rowNumber) {
              cell.media = {
                display: column.display,
                value: String(value ?? ''),
              }
              return ''
            }
            return resolveCellText(value, column, props)
          },
          (error) => reportTableCellFailure(cell, error, options.onWarning),
          () => {
            cell.blank = true
            return ''
          },
        )
      }
      cells.push(cell)
    }
    return {
      cells,
      heightMm: rowHeights[row],
      kind,
      sourceRowIndex: sourceIndexes[row],
    }
  })

  if (
    columns.some(
      (column) => column.headerStyle?.borders || column.bodyStyle?.borders,
    )
  ) {
    applyColumnBorders(gridRows)
  }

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
  resetBlankRowHeights(props, layout)
  if (props.heightMode === 'auto' && columns.some((column) => column.display)) {
    // 合并格只对其跨越的行提出一次高度要求，不给每一行重复预留整张图片。
    for (const row of layout.rows) {
      for (const cell of row.cells) {
        if (!cell.media || cell.blank) {
          continue
        }
        const span = layout.rows.slice(cell.row, cell.row + cell.rowSpan)
        const occupied = span.reduce((sum, item) => sum + item.heightMm, 0)
        const need = mediaCellHeight(props, layout, cell)
        const extra = Math.max(0, need - occupied) / span.length
        for (const item of span) {
          item.heightMm += extra
        }
      }
    }
    layout.heightMm = round(
      layout.rows.reduce((sum, r) => sum + r.heightMm, 0) +
        resolveTableBorderHeightMm(props),
      3,
    )
  }
  return layout
}

/** 测量完整表格布局，应用分页单元格高度上限和指定的补高。 */
export function buildTableLayout(
  props: TableProps,
  options: TableLayoutOptions,
): TableLayout {
  const layout = buildTableGrid(props, options)
  measureTableLayout(props, options, layout)

  // 媒体已按分页预算缩放；整块已容纳时不要再逐格恢复而误清正常表头。
  if (
    options.maxCellHeightMm !== undefined &&
    (props.mediaRowLimitMm === undefined ||
      layout.heightMm > options.maxCellHeightMm)
  ) {
    recoverOversizedCells(props, options, layout)
  }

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

/** 按合并后的净宽和本页可用高度测量媒体，不依赖图片加载。 */
function mediaCellHeight(
  props: TableProps,
  layout: TableLayout,
  cell: TableLayoutCell,
): number {
  if (!cell.media) {
    return 0
  }
  const inset = mediaInsets(cell, resolveTableCellStyle(props, cell).paddingMm)
  const width = layout.colWidthsMm
    .slice(cell.col, cell.col + cell.colSpan)
    .reduce((a, b) => a + b, 0)
  const cap = props.mediaRowLimitMm ?? Infinity
  const size = fitTableMedia(
    cell.media.display,
    width - inset.left - inset.right,
    cap - inset.top - inset.bottom,
  )
  return size.height + inset.top + inset.bottom
}

function resetBlankRowHeights(props: TableProps, layout: TableLayout): void {
  for (const row of layout.rows) {
    if (row.cells.some((cell) => cell.blank)) {
      row.heightMm = Math.max(
        0.5,
        ...row.cells.map((cell) => {
          if (cell.blank) {
            return 0.5
          }
          const style = resolveTableCellStyle(props, cell)
          if (cell.media) {
            return mediaCellHeight(props, layout, cell)
          }
          return (
            ptToMm(style.fontSizePt) * TABLE_LINE_HEIGHT + style.paddingMm * 2
          )
        }),
      )
    }
  }
  layout.heightMm = round(
    layout.rows.reduce((sum, row) => sum + row.heightMm, 0) +
      resolveTableBorderHeightMm(props),
    3,
  )
}

/** 只在最小分页块仍超高时执行；每个单元格至多恢复一次。 */
function recoverOversizedCells(
  props: TableProps,
  options: TableLayoutOptions,
  layout: TableLayout,
): void {
  const limit = options.maxCellHeightMm as number
  for (const kind of ['body', 'header', 'summary'] as const) {
    const reserved = layout.rows
      .filter((row) => row.kind !== kind)
      .reduce((sum, row) => {
        let minimum = resolveRowHeightMm(props, false)
        if (row.kind === 'header') {
          minimum =
            resolveHeaderHeightMm(props) /
            Math.max(1, props.headerRows?.length ?? 1)
        } else if (row.kind === 'summary') {
          minimum = resolveSummaryHeightMm(props)
        }
        return sum + Math.min(row.heightMm, minimum)
      }, 0)
    const available = Math.max(
      0,
      limit - reserved - resolveTableBorderHeightMm(props),
    )
    let changed = false
    for (const row of layout.rows.filter((entry) => entry.kind === kind)) {
      for (const cell of row.cells) {
        if (cell.blank || (!cell.text && !cell.media)) {
          continue
        }
        const height = measureCellHeight(props, options, layout, cell)
        if (!Number.isFinite(height) || height > available + 0.001) {
          reportTableCellFailure(
            cell,
            new Error(trans('elements.tableElement.cellTooTall')),
            options.onWarning,
          )
          cell.blank = true
          cell.text = ''
          delete cell.media
          changed = true
        }
      }
    }
    if (changed) {
      resetBlankRowHeights(props, layout)
      measureTableLayout(props, options, layout)
    }
  }
}

function measureCellHeight(
  props: TableProps,
  options: TableLayoutOptions,
  layout: TableLayout,
  cell: TableLayoutCell,
): number {
  const style = resolveTableCellStyle(props, cell)
  if (cell.media) {
    return mediaCellHeight(props, layout, cell)
  }
  if (typeof document === 'undefined' || !document.body) {
    return ptToMm(style.fontSizePt) * TABLE_LINE_HEIGHT + style.paddingMm * 2
  }
  const widths = layout.colWidthsMm.slice(cell.col, cell.col + cell.colSpan)
  const isolated: TableLayout = {
    colWidthsMm: widths,
    heightMm:
      ptToMm(style.fontSizePt) * TABLE_LINE_HEIGHT + style.paddingMm * 2,
    rows: [
      {
        cells: [{ ...cell, col: 0, row: 0, rowSpan: 1 }],
        heightMm: 0.5,
        kind: cell.kind,
        sourceRowIndex: cell.sourceRowIndex,
      },
    ],
    widthMm: widths.reduce((sum, width) => sum + width, 0),
  }
  measureTableLayout(
    props,
    { ...options, elementWidthMm: isolated.widthMm },
    isolated,
  )
  return isolated.heightMm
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
  host.innerHTML = renderTableLayoutHtml(
    props,
    options,
    layout,
    PX_PER_MM,
    undefined,
    true,
  )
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

interface BorderCandidate {
  cell: TableLayoutCell
  custom: boolean
  end: number
  side: keyof TableEdgeSet
  start: number
  style: TableEdgeSet[keyof TableEdgeSet]
}

function resolveColumnBorders(
  cell: TableLayoutCell,
  rows: TableLayoutRow[],
): TableEdgeSet | undefined {
  const { column, kind, row, rowSpan } = cell
  const borders =
    kind === 'header' ? column.headerStyle?.borders : column.bodyStyle?.borders
  if (kind === 'summary' || !borders) {
    return undefined
  }
  const inner =
    borders.mode === 'all' || borders.mode === 'horizontal'
      ? borders.inner
      : null
  return {
    bottom:
      rows[row + rowSpan]?.kind === kind
        ? inner
        : (borders.bottom ?? borders.outer),
    left: borders.left ?? borders.outer,
    right: borders.right ?? borders.outer,
    top: rows[row - 1]?.kind === kind ? inner : (borders.top ?? borders.outer),
  }
}

function visibleBorderWidth(style: BorderCandidate['style']): number {
  return style && isVisibleColor(style.color) ? style.width : 0
}

/** 共边使用同一条线；列覆盖优先，两个覆盖相遇时选较宽的可见线。 */
function applyColumnBorders(rows: TableLayoutRow[]): void {
  const lines = new Map<string, BorderCandidate[]>()
  for (const row of rows) {
    for (const cell of row.cells) {
      const edges = resolveColumnBorders(cell, rows)
      for (const side of ['bottom', 'left', 'right', 'top'] as const) {
        const horizontal = side === 'top' || side === 'bottom'
        let key: string
        if (horizontal) {
          key = `h:${side === 'top' ? cell.row : cell.row + cell.rowSpan}`
        } else {
          key = `v:${side === 'left' ? cell.col : cell.col + cell.colSpan}`
        }
        const start = horizontal ? cell.col : cell.row
        const candidate: BorderCandidate = {
          cell,
          custom: edges !== undefined,
          end: start + (horizontal ? cell.colSpan : cell.rowSpan),
          side,
          start,
          style: edges ? edges[side] : cell.edges[side],
        }
        const line = lines.get(key)
        if (line) {
          line.push(candidate)
        } else {
          lines.set(key, [candidate])
        }
      }
    }
  }

  for (const line of lines.values()) {
    if (!line.some((edge) => edge.custom)) {
      continue
    }
    line.sort((a, b) => a.start - b.start)
    // 合并单元格的一侧可能跨越多个邻居，重叠线段使用同一个结果。
    let index = 0
    while (index < line.length) {
      const start = index
      let end = line[index].end
      let winner: BorderCandidate | undefined
      do {
        const edge = line[index++]
        end = Math.max(end, edge.end)
        if (
          edge.custom &&
          (!winner ||
            visibleBorderWidth(edge.style) > visibleBorderWidth(winner.style))
        ) {
          winner = edge
        }
      } while (index < line.length && line[index].start < end)
      if (winner) {
        for (let i = start; i < index; i++) {
          const { cell, side } = line[i]
          cell.edges[side] = winner.style
        }
      }
    }
  }
}

function sideLine(
  borders: TableProps['borders'],
  side: 'left' | 'right',
  exterior: boolean,
  props: TableProps,
): null | TableBorderStyle {
  if (borders.mode === 'threeLine') {
    return null
  }
  return exterior ? edgeStyle(borders[side] ?? borders.outer) : vLine(props)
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
      left: sideLine(regionBorders, 'left', col === 0, regionProps),
      right: sideLine(
        regionBorders,
        'right',
        colEnd === colCount - 1,
        regionProps,
      ),
      top: firstInRegion
        ? edgeStyle(regionBorders.top ?? outer)
        : hLine(regionProps),
    }
  }
  const borders = props.borders
  const outer = borders?.outer
  const headerBottom =
    borders?.headerBottom ??
    (borders.mode === 'threeLine' ? borders.inner : undefined)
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
  const left = sideLine(borders, 'left', col === 0, props)
  const right = sideLine(borders, 'right', colEnd === colCount - 1, props)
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

/** 跨页切块结果：描述单个分页块的行集、总高度与表头/汇总显示状态。 */
export interface TableChunk {
  /** 本块内容留空的单元格 key 列表（格式为 `body:行:列`）。 */
  blankCells?: string[]
  /** 本块表格总高度，单位 mm。 */
  heightMm: number
  /** 仅在完整分页片段仍容不下媒体时设置。 */
  mediaRowLimitMm?: number
  /** 本块输出的表体行矩阵（包含空白补行）。 */
  rows: string[][]
  /** 本块是否显示表头。 */
  showHeader: boolean
  /** 本块是否显示汇总行。 */
  showSummary: boolean
  /** 本块首行对应的源数据行索引（从 0 开始）。 */
  startRow: number
}

function blankRows(count: number, colCount: number): string[][] {
  return Array.from({ length: Math.max(0, count) }, () => {
    return Array.from({ length: colCount }, () => {
      return ''
    })
  })
}

const TABLE_PAGINATION_ROUNDING_TOLERANCE_MM = 0.01

/**
 * 按可用页高切块：仅 auto 高度 + 允许跨页时生效，否则返回 null（整表单块）。
 * rowsPerPage 优先于高度推算容量（固定行数 / 指定行后分页）；
 * 空白补行把每块补齐到固定行数；汇总行按 scope 挂载。
 * 分页高度判定容纳画布坐标与表格布局的取整差值。
 */
export function splitTableChunks(
  ...args: Parameters<typeof splitTableChunkSteps>
): null | TableChunk[] {
  return drainRenderSteps(splitTableChunkSteps(...args))
}

/** 分批测量、分页；跨行合并和汇总仍采用整表高度口径。 */
export function* splitTableChunkSteps(
  props: TableProps,
  availableHeightMm: number,
  continuationHeightMm = availableHeightMm,
  getAvailableHeight?: (chunkIndex: number) => number,
  elementWidthMm = 120,
  onWarning?: (message: string) => void,
  incremental = false,
): Generator<void, null | TableChunk[]> {
  if (props.heightMode !== 'auto' || props.pagination?.crossPage === false) {
    return null
  }
  const rows = Array.isArray(props.rows) ? props.rows : []
  const columns = Array.isArray(props.columns) ? props.columns : []
  const summaryEnabled = props.summary?.enabled === true
  const hasMedia = columns.some((column) => column.display && !column.rowNumber)
  const rowHeightMm =
    hasMedia && props.pagination.fillEmptyRows
      ? buildTableGrid(
          {
            ...props,
            headerVisible: false,
            merges: [],
            resolvedMerges: [],
            rows: [columns.map(() => '')],
            summary: { ...props.summary, enabled: false },
          },
          { elementHeightMm: 0, elementWidthMm },
        ).rows[0].heightMm
      : resolveRowHeightMm(props)
  const merges = resolveTableMerges(props)
  const measureOptions = { elementHeightMm: 0, elementWidthMm, onWarning }
  const bodyHeights: number[] = []
  let headerHeightMm = 0
  let summaryHeightMm = 0
  const batchSize =
    incremental &&
    !summaryEnabled &&
    !props.heightFill &&
    !props.blankCells?.length &&
    merges.length === 0
      ? 64
      : Math.max(rows.length, 1)
  let offset = 0
  do {
    const batch =
      batchSize >= rows.length
        ? props
        : {
            ...props,
            resolvedMerges: [],
            rowOffset: (props.rowOffset ?? 0) + offset,
            rows: rows.slice(offset, offset + batchSize),
            sourceRows: undefined,
          }
    const measured = buildTableLayout(batch, measureOptions)
    let header = 0
    for (const row of measured.rows) {
      if (row.kind === 'body') {
        bodyHeights.push(row.heightMm)
      } else if (row.kind === 'header') {
        header += row.heightMm
      } else if (row.kind === 'summary') {
        summaryHeightMm = row.heightMm
      }
    }
    headerHeightMm = Math.max(headerHeightMm, header)
    offset += batchSize
    yield
  } while (offset < rows.length)
  function bodyHeight(start: number, count: number): number {
    return bodyHeights
      .slice(start, start + count)
      .reduce((sum, height) => sum + height, 0)
  }
  const borderHeightMm = resolveTableBorderHeightMm(props)
  const configuredRows = Math.max(
    0,
    Math.trunc(
      props.pagination?.fixedRows === true
        ? (props.pagination.rowsPerPage ?? 0)
        : 0,
    ),
  )
  function getHeightLimit(chunkIndex: number): number {
    const height =
      getAvailableHeight?.(chunkIndex) ??
      (chunkIndex === 0 ? availableHeightMm : continuationHeightMm)
    return height + TABLE_PAGINATION_ROUNDING_TOLERANCE_MM
  }
  function buildChunk(
    slice: string[][],
    isFirst: boolean,
    isLast: boolean,
    startRow: number,
    capacity: number,
    recoveryHeightMm?: number,
    warn = onWarning,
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
    const mediaRowLimitMm =
      recoveryHeightMm !== undefined && hasMedia
        ? Math.max(
            0,
            recoveryHeightMm -
              chunkHeaderHeightMm -
              (showSummary ? summaryHeightMm : 0) -
              borderHeightMm -
              0.1,
          )
        : undefined
    const chunkProps: TableProps = {
      ...props,
      headerVisible: showHeader,
      mediaRowLimitMm,
      resolvedMerges: sliceTableMerges(merges, startRow, padded.length),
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
      maxCellHeightMm: recoveryHeightMm,
      onWarning: warn,
    })
    chunkProps.blankCells = [
      ...new Set([
        ...(props.blankCells ?? []),
        ...layout.rows.flatMap((row) =>
          row.cells.filter((cell) => cell.blank).map(tableCellKey),
        ),
      ]),
    ]
    return {
      blankCells: chunkProps.blankCells,
      heightMm: Math.max(
        layout.heightMm,
        recoveryHeightMm !== undefined || (merges.length > 0 && hasMedia)
          ? layout.heightMm
          : round(
              chunkHeaderHeightMm +
                bodyHeight(startRow, slice.length) +
                Math.max(0, padded.length - slice.length) * rowHeightMm +
                (showSummary ? summaryHeightMm : 0) +
                borderHeightMm,
              3,
            ),
      ),
      mediaRowLimitMm,
      rows: padded,
      showHeader,
      showSummary,
      startRow,
    }
  }

  const chunks: TableChunk[] = []
  const deferredFirstChunk: TableChunk = {
    heightMm: 0,
    rows: [],
    showHeader: false,
    showSummary: false,
    startRow: 0,
  }
  function fitsHeight(chunk: TableChunk, heightLimit: number): boolean {
    return Number.isFinite(chunk.heightMm) && chunk.heightMm <= heightLimit
  }
  let start = 0
  do {
    const isFirst = chunks.length === 0
    const heightLimit = getHeightLimit(chunks.length)
    const firstDataChunk = start === 0
    const showHeader =
      props.headerVisible !== false &&
      (firstDataChunk || props.pagination?.repeatHeader !== false)
    const reserved = (showHeader ? headerHeightMm : 0) + borderHeightMm
    const reserveSummary =
      summaryEnabled &&
      (props.summary.scope === 'eachPage' ||
        bodyHeight(start, rows.length - start) + reserved + summaryHeightMm <=
          heightLimit)
    const bodyAvailable =
      heightLimit - reserved - (reserveSummary ? summaryHeightMm : 0)
    let heightCapacity = 0
    let occupied = 0
    while (start + heightCapacity < rows.length) {
      const next = bodyHeights[start + heightCapacity]
      if (occupied + next > bodyAvailable) {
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
    if (
      !hasMedia &&
      isFirst &&
      heightCapacity < 1 &&
      rows.length > start &&
      getHeightLimit(1) > heightLimit
    ) {
      chunks.push(deferredFirstChunk)
      continue
    }
    // 至少构造一行候选；无法容纳时恢复单元格，恢复失败交给通用元素隔离。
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
      capacity > 1 &&
      rows.length - start > 1
    ) {
      capacity = Math.min(capacity - 1, rows.length - start - 1)
    }
    let end = Math.min(rows.length, start + capacity)
    let isLast =
      end >= rows.length &&
      (!summaryEnabled ||
        props.summary.scope === 'eachPage' ||
        bodyHeight(start, end - start) + reserved + summaryHeightMm <=
          heightLimit)
    let chunk = buildChunk(
      rows.slice(start, end),
      firstDataChunk,
      isLast,
      start,
      capacity,
    )
    // 切开跨行合并或每页汇总后需要再次测量，容量不能只依赖整表行高。
    while (chunk.heightMm > heightLimit && end - start > 1) {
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
    if (!fitsHeight(chunk, heightLimit)) {
      const continuationLimit =
        hasMedia && isFirst ? getHeightLimit(1) : heightLimit
      const canDefer = continuationLimit > heightLimit
      // 续页能容纳完整媒体行时优先续排，否则先尝试在首页缩放。
      if (canDefer && fitsHeight(chunk, continuationLimit)) {
        chunks.push(deferredFirstChunk)
        continue
      }
      if (
        hasMedia &&
        end === rows.length &&
        summaryEnabled &&
        reserved + summaryHeightMm < heightLimit
      ) {
        isLast = true
      }
      const recoveryWarnings: string[] = []
      chunk = buildChunk(
        rows.slice(start, end),
        firstDataChunk,
        isLast,
        start,
        capacity,
        heightLimit,
        (message) => recoveryWarnings.push(message),
      )
      const recovered = fitsHeight(chunk, heightLimit)
      if (canDefer && (!recovered || recoveryWarnings.length > 0)) {
        chunks.push(deferredFirstChunk)
        continue
      }
      for (const message of recoveryWarnings) {
        onWarning?.(message)
      }
      if (!recovered) {
        throw new DesignerException(
          trans('elements.tableElement.paginationFailed'),
          { code: 'render.pagination-failed' },
        )
      }
    }
    chunks.push(chunk)
    start = end
    yield
    if (start >= rows.length && !isLast) {
      const summaryHeightLimit = getHeightLimit(chunks.length)
      const summaryChunk = buildChunk(
        [],
        false,
        true,
        start,
        0,
        summaryHeightLimit,
      )
      if (!fitsHeight(summaryChunk, summaryHeightLimit)) {
        throw new DesignerException(
          trans('elements.tableElement.paginationFailed'),
          { code: 'render.pagination-failed' },
        )
      }
      chunks.push(summaryChunk)
    }
  } while (start < rows.length)
  if (
    chunks.length === 1 &&
    chunks[0].rows.length === rows.length &&
    chunks[0].mediaRowLimitMm === undefined &&
    !chunks[0].blankCells?.length
  ) {
    return null
  }
  return chunks
}
