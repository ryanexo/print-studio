/**
 * 表格数据模型与样式求值：类型、默认值、属性归一化、行高公式。
 * 纯函数，不依赖 Vue / DOM；画布预览、HTML / PDF 解析器共用。
 *
 * 三级样式优先级：单元格样式（cellOverrides / 汇总行样式）> 列样式 > 表格默认样式。
 */

import { isPlainObject } from '@/core/data-context'
import { isNoColor } from '@/core/render/color'
import { ptToMm, PX_PER_MM } from '@/core/units'
import { trans } from '@/locales/runtime'

import {
  resolveTableBodyStyle,
  resolveTableHeaderStyle,
} from './table-cell-style'

export type TableHAlign = 'center' | 'left' | 'right'
export type TableVAlign = 'bottom' | 'middle' | 'top'
export type TableLineStyle = 'dashed' | 'dotted' | 'solid'
export type TableWidthMode = 'fixed' | 'percent' | 'weight'
export type TableCellFormatType =
  'currency' | 'date' | 'lower' | 'none' | 'number' | 'thousand' | 'upper'

export interface TableBorderStyle {
  color: string
  style: TableLineStyle
  width: number
}

/**
 * 边框模型：mode 决定内部分隔线画哪些（外框始终由 outer/四边覆盖决定）。
 * headerBottom 用于表头底部独立加粗线（单据场景）。
 */
export interface TableBorders {
  bottom?: TableBorderStyle
  headerBottom?: TableBorderStyle
  inner: TableBorderStyle
  left?: TableBorderStyle
  mode: 'all' | 'horizontal' | 'none' | 'outer' | 'vertical'
  outer: TableBorderStyle
  right?: TableBorderStyle
  top?: TableBorderStyle
}

export interface TableCellFormat {
  /** number/thousand/currency 的小数位；date 的 pattern 用 pattern 字段 */
  digits?: number
  /** date 格式化模式，如 yyyy-MM-dd、HH:mm */
  pattern?: string
  type: TableCellFormatType
}

/** 单元格级样式覆盖（第三级优先级）：静态默认数据单元格与汇总行 */
export interface TableCellOverride {
  align?: TableHAlign
  background?: string
  bold?: boolean
  color?: string
  fontFamily?: string
  fontSize?: number
  paddingMm?: number
  vAlign?: TableVAlign
  wrap?: boolean
}

export interface TableColumnStyle extends TableCellOverride {
  borders?: TableBorders
}

export interface TableColumn {
  align?: TableHAlign
  background?: string
  /** 数据绑定字段（相对绑定数组的当前元素，如 name）；序号列或未绑定行时忽略。 */
  bind?: string
  /** 表体独立样式；未设置时继承表体统一样式。 */
  bodyStyle?: TableColumnStyle
  bold?: boolean
  color?: string
  fontSize?: number
  /** 单元格内容格式化（金额 / 日期 / 数字…） */
  format?: TableCellFormat
  headerStyle?: TableColumnStyle
  maxWidthMm?: number
  /** 纵向动态合并：相邻行取值相同时按列合并单元格 */
  mergeSame?: boolean
  minWidthMm?: number
  /** 空值处理：该列取值为空时的替代文本；缺省回退表级 nullText */
  nullText?: string
  /** 自动生成从 1 开始的明细行号，不使用绑定字段或静态值。 */
  rowNumber?: boolean
  title: string
  vAlign?: TableVAlign
  /** 宽度值：weight 权重 / percent 百分比 / fixed 毫米，由 widthMode 决定 */
  width: number
  widthMode?: TableWidthMode
  /** 自动换行；false 时单行显示、超出裁剪 */
  wrap?: boolean
}

/** 静态手动合并（默认数据行）：锚点 + 跨度 */
export interface TableCellMerge {
  col: number
  colspan: number
  row: number
  rowspan: number
}

export interface TableMergeRule {
  columns: number[]
  fields?: string[]
  type: 'fields'
}

/** 汇总行（合计行）：列级配置 sum 求和 / text 自定义文本 */
export interface TableSummary {
  borders?: TableBorders
  /** key 为列索引字符串 */
  columns: Record<
    string,
    { style?: TableCellOverride; text?: string; type: 'none' | 'sum' | 'text' }
  >
  enabled: boolean
  position: 'bottom' | 'top'
  /** eachPage：每页都显示（当页小计）；lastPage：仅最后一页（全量合计） */
  scope: 'eachPage' | 'lastPage'
  style?: TableCellOverride
  /**
   * 已求值的各列文本（按列序）。运行时派生：跨页切块时由 paginate 写入
   * （lastPage 全量合计 / eachPage 当页小计），normalizeTableProps 会丢弃。
   */
  values?: string[]
}

export interface TableOverflow {
  elementId: string
  enabled: boolean
  message: string
  messageAlign?: '' | TableHAlign
  messageVAlign?: '' | TableVAlign
  scope: 'all' | 'remaining'
  templateId: string
  threshold: number
}

export interface TablePagination {
  /** 跨页策略：false 时超出部分裁剪不跨页 */
  crossPage: boolean
  /** 空白补行：数据不足时补空行到每页固定行数（出库单 / 送货单场景） */
  fillEmptyRows: boolean
  fixedRows?: boolean
  positionMode?: 'fixed' | 'flow'
  /** 跨页时下一页重复表头 */
  repeatHeader: boolean
  /** 固定模式下的每页行数；兼作空白补行的补齐目标。 */
  rowsPerPage: number
}

export interface TableProps {
  background: string
  /** 本次输出留空的单元格，key 为 kind:源行号:列号；不修改原始值。 */
  blankCells?: string[]
  /** 表体统一水平对齐；缺省时左对齐。 */
  bodyAlign?: '' | TableHAlign
  /** 表体统一加粗；缺省时不加粗。 */
  bodyBold?: boolean
  /** 表体统一垂直对齐；缺省时居中。 */
  bodyVAlign?: '' | TableVAlign
  /** 表体统一自动换行；缺省时开启。 */
  bodyWrap?: boolean
  borders: TableBorders
  /**
   * 设计态定界框高度（mm），由绑定解析阶段写入。输出态 measureSize 会把节点高度
   * 改写为内容自然高度，分页 / 超限判断需以定界框作为单页可用空间上限。
   */
  boxHeightMm?: number
  /**
   * 单元格样式覆盖（第三级优先级）：key 为静态默认数据行的 `${row}:${col}`。
   * 绑定数据后行是动态的，覆盖仅对静态行有意义；本版本不提供自由编辑 UI。
   */
  cellOverrides?: Record<string, TableCellOverride>
  color: string
  columns: TableColumn[]
  fontFamily: string
  fontSize: number
  /** 表头整体水平对齐；'' 或缺省时跟随各列 align */
  headerAlign?: '' | TableHAlign
  headerBackground: string
  headerBold?: boolean
  headerBorders?: TableBorders
  headerColor: string
  headerFontFamily?: string
  headerFontSize?: number
  headerHeightMm?: number
  headerHeightMode?: 'auto' | 'fixed'
  headerMerges?: TableCellMerge[]
  headerPaddingMm?: number
  headerRows?: string[][]
  headerVAlign?: TableVAlign
  headerVisible: boolean
  headerWrap?: boolean
  /** 运行时布局约束：仅由指定表体行吸收最小总高度的剩余空间。 */
  heightFill?: { bodyRow: number; minHeightMm: number }
  /** 表格高度：auto 按自然行高（支持跨页）；fixed 压缩行高填满定界框 */
  heightMode: 'auto' | 'fixed'
  mergeRules?: TableMergeRule[]
  merges?: TableCellMerge[]
  /** 最小行高下限（mm），仅 auto 模式参与行高计算 */
  minRowHeightMm?: number
  /** 表级空值默认文本；列级 nullText 优先 */
  nullText?: string
  overflow: TableOverflow
  /** 单元格内边距（mm） */
  padding: number
  pagination: TablePagination
  resolvedMerges?: TableCellMerge[]
  rowOffset?: number
  rows: string[][]
  sourceRows?: unknown[]
  stripe: boolean
  stripeColor: string
  summary: TableSummary
}

/** 单元格行高倍数：预览与 PDF 输出一致，行最小高度据此可确定计算 */
export const TABLE_LINE_HEIGHT = 1.25

export function defaultTableBorderStyle(
  color = '#999999',
  width = 0.2,
): TableBorderStyle {
  return { color, style: 'solid', width }
}

export function defaultTableBorders(
  color = '#999999',
  width = 0.2,
): TableBorders {
  return {
    inner: defaultTableBorderStyle(color, width),
    mode: 'all',
    outer: defaultTableBorderStyle(color, width),
  }
}

export function defaultTableSummary(): TableSummary {
  return { columns: {}, enabled: false, position: 'bottom', scope: 'lastPage' }
}

export function defaultTablePagination(): TablePagination {
  return {
    crossPage: true,
    fillEmptyRows: false,
    fixedRows: false,
    positionMode: 'fixed',
    repeatHeader: true,
    rowsPerPage: 0,
  }
}

function toBorderStyle(
  raw: unknown,
  fallback: TableBorderStyle,
): TableBorderStyle {
  if (!isPlainObject(raw)) {
    return { ...fallback }
  }
  return {
    color: typeof raw.color === 'string' ? raw.color : fallback.color,
    style:
      raw.style === 'dashed' || raw.style === 'dotted' ? raw.style : 'solid',
    width:
      typeof raw.width === 'number' && raw.width > 0
        ? raw.width
        : fallback.width,
  }
}

function toBorders(raw: unknown): TableBorders {
  const fallback = defaultTableBorderStyle()
  if (!isPlainObject(raw)) {
    return defaultTableBorders()
  }
  const source = raw as Partial<TableBorders>
  const outer = toBorderStyle(source.outer, fallback)
  const inner = toBorderStyle(source.inner, fallback)
  return {
    bottom: source.bottom ? toBorderStyle(source.bottom, outer) : undefined,
    headerBottom: source.headerBottom
      ? toBorderStyle(source.headerBottom, outer)
      : undefined,
    inner,
    left: source.left ? toBorderStyle(source.left, outer) : undefined,
    mode: (
      ['all', 'horizontal', 'none', 'outer', 'vertical'] as const
    ).includes(source.mode as TableBorders['mode'])
      ? (source.mode as TableBorders['mode'])
      : 'all',
    outer,
    right: source.right ? toBorderStyle(source.right, outer) : undefined,
    top: source.top ? toBorderStyle(source.top, outer) : undefined,
  }
}

function toHorizontalAlign(value: unknown): TableHAlign {
  return value === 'center' || value === 'right' ? value : 'left'
}

function toColumnStyle(raw: unknown): TableColumnStyle | undefined {
  if (!isPlainObject(raw)) {
    return undefined
  }
  return {
    ...raw,
    borders: isPlainObject(raw.borders) ? toBorders(raw.borders) : undefined,
  }
}

function toSummary(raw: unknown): TableSummary {
  if (!isPlainObject(raw)) {
    return defaultTableSummary()
  }
  const source = raw as Partial<TableSummary>
  const columns: TableSummary['columns'] = {}
  if (isPlainObject(source.columns)) {
    for (const [key, value] of Object.entries(source.columns)) {
      if (!isPlainObject(value)) {
        continue
      }
      columns[key] = {
        style: isPlainObject(value.style)
          ? (value.style as TableCellOverride)
          : undefined,
        text: typeof value.text === 'string' ? value.text : undefined,
        type:
          value.type === 'sum' || value.type === 'text' ? value.type : 'none',
      }
    }
  }
  return {
    borders: isPlainObject(source.borders)
      ? toBorders(source.borders)
      : undefined,
    columns,
    enabled: source.enabled === true,
    position: source.position === 'top' ? 'top' : 'bottom',
    scope: source.scope === 'eachPage' ? 'eachPage' : 'lastPage',
    style: isPlainObject(source.style)
      ? (source.style as TableCellOverride)
      : undefined,
    // 分页块下发的派生汇总值必须原样穿过 normalize（渲染入口会再次归一化）
    values: Array.isArray(source.values)
      ? (source.values as string[]).map((value) => {
          return String(value)
        })
      : undefined,
  }
}

/** 构造带派生值的汇总配置（跨页切块时使用，values 不落文档模型） */
export function withSummaryValues(
  summary: TableSummary,
  values: string[],
): TableSummary {
  return { ...summary, values }
}

function toPagination(raw: unknown): TablePagination {
  if (!isPlainObject(raw)) {
    return defaultTablePagination()
  }
  const source = raw as Partial<TablePagination>
  let rowsPerPage = source.fixedRows ? 10 : 0
  if (
    typeof source.rowsPerPage === 'number' &&
    Number.isFinite(source.rowsPerPage) &&
    source.rowsPerPage >= 1
  ) {
    rowsPerPage = Math.trunc(source.rowsPerPage)
  }

  return {
    crossPage: source.crossPage !== false,
    fillEmptyRows: source.fillEmptyRows === true,
    fixedRows: source.fixedRows === true,
    positionMode: source.positionMode === 'flow' ? 'flow' : 'fixed',
    repeatHeader: source.repeatHeader !== false,
    rowsPerPage,
  }
}

export function normalizeTableMergeRules(raw: unknown): TableMergeRule[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw.flatMap((rule): TableMergeRule[] => {
    if (
      !isPlainObject(rule) ||
      rule.type !== 'fields' ||
      !Array.isArray(rule.columns)
    ) {
      return []
    }
    return [
      {
        columns: rule.columns.filter((index): index is number => {
          return (
            typeof index === 'number' && Number.isInteger(index) && index >= 0
          )
        }),
        fields: Array.isArray(rule.fields)
          ? rule.fields.filter((field): field is string => {
              return typeof field === 'string'
            })
          : [],
        type: 'fields',
      },
    ]
  })
}

/** 表格属性归一化：补全默认值并校验配置，加载与渲染前均可调用（幂等）。 */
export function normalizeTableProps(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const props: Record<string, unknown> = { ...raw }
  if (
    typeof props.boxHeightMm !== 'number' ||
    !Number.isFinite(props.boxHeightMm) ||
    props.boxHeightMm <= 0
  ) {
    delete props.boxHeightMm
  }

  props.borders = toBorders(props.borders)
  if (isPlainObject(props.headerBorders)) {
    props.headerBorders = toBorders(props.headerBorders)
  }
  props.background =
    typeof props.background === 'string' ? props.background : '#ffffff'
  // 显式传入的 props 会整体替换 createProps 结果，排版字段在此统一回填默认值，
  // 保证样式解析与字体收集（getResources）不会遇到 undefined。
  if (typeof props.fontFamily !== 'string' || props.fontFamily === '') {
    props.fontFamily = 'Microsoft YaHei'
  }
  props.color =
    typeof props.color === 'string' && props.color !== ''
      ? props.color
      : '#222222'
  if (
    props.bodyAlign !== 'left' &&
    props.bodyAlign !== 'center' &&
    props.bodyAlign !== 'right'
  ) {
    props.bodyAlign = ''
  }
  props.bodyVAlign =
    props.bodyVAlign === 'top' ||
    props.bodyVAlign === 'middle' ||
    props.bodyVAlign === 'bottom'
      ? props.bodyVAlign
      : ''
  if (typeof props.bodyBold !== 'boolean') {
    delete props.bodyBold
  }
  if (typeof props.bodyWrap !== 'boolean') {
    delete props.bodyWrap
  }
  props.fontSize =
    typeof props.fontSize === 'number' && props.fontSize > 0
      ? props.fontSize
      : 9
  props.padding =
    typeof props.padding === 'number' && props.padding >= 0
      ? props.padding
      : 1.5
  props.heightMode = props.heightMode === 'fixed' ? 'fixed' : 'auto'
  const heightFill = props.heightFill
  if (
    !isPlainObject(heightFill) ||
    !Number.isInteger(heightFill.bodyRow) ||
    Number(heightFill.bodyRow) < 0 ||
    typeof heightFill.minHeightMm !== 'number' ||
    !Number.isFinite(heightFill.minHeightMm) ||
    heightFill.minHeightMm <= 0
  ) {
    delete props.heightFill
  }
  props.summary = toSummary(props.summary)
  const overflow = isPlainObject(props.overflow) ? props.overflow : {}
  props.overflow = {
    elementId: typeof overflow.elementId === 'string' ? overflow.elementId : '',
    enabled: overflow.enabled === true,
    message:
      typeof overflow.message === 'string'
        ? overflow.message
        : trans('elements.tableElement.overflowMessageDefault'),
    messageAlign:
      overflow.messageAlign === 'left' ||
      overflow.messageAlign === 'center' ||
      overflow.messageAlign === 'right'
        ? overflow.messageAlign
        : '',
    messageVAlign:
      overflow.messageVAlign === 'top' ||
      overflow.messageVAlign === 'middle' ||
      overflow.messageVAlign === 'bottom'
        ? overflow.messageVAlign
        : '',
    scope: overflow.scope === 'remaining' ? 'remaining' : 'all',
    templateId:
      typeof overflow.templateId === 'string' ? overflow.templateId : '',
    threshold:
      typeof overflow.threshold === 'number' &&
      Number.isFinite(overflow.threshold)
        ? Math.max(1, Math.trunc(overflow.threshold))
        : 8,
  }
  props.pagination = toPagination(props.pagination)
  props.merges = Array.isArray(props.merges) ? props.merges : []
  props.mergeRules = normalizeTableMergeRules(props.mergeRules)
  props.minRowHeightMm =
    typeof props.minRowHeightMm === 'number' && props.minRowHeightMm >= 0
      ? props.minRowHeightMm
      : 0
  if (typeof props.nullText !== 'string') {
    props.nullText = ''
  }
  if (!Array.isArray(props.columns)) {
    props.columns = []
  }
  if (!Array.isArray(props.rows)) {
    props.rows = []
  }
  props.columns = (props.columns as TableColumn[]).map((column) => {
    const legacyRowNumber =
      typeof column.bind === 'string' && column.bind.trim() === '$rowNumber'
    return {
      ...column,
      align:
        column.align === undefined
          ? undefined
          : toHorizontalAlign(column.align),
      bind: legacyRowNumber ? undefined : column.bind,
      bodyStyle: toColumnStyle(column.bodyStyle),
      headerStyle: toColumnStyle(column.headerStyle),
      rowNumber:
        (column.rowNumber ?? legacyRowNumber) === true ? true : undefined,
      title: column.title ?? '',
      width:
        typeof column.width === 'number' && column.width > 0 ? column.width : 1,
      // 列宽值和模式是一组配置，不能把默认权重与其他表格的单位混用。
      widthMode:
        column.widthMode === 'fixed' || column.widthMode === 'percent'
          ? column.widthMode
          : 'weight',
    }
  })
  return props
}

/** 生效边框宽度（mm）：边框模型的内线宽度。 */
export function borderWidthOf(props: TableProps): number {
  return props.borders.inner.width
}

/** 浏览器可见边框至少占 1 CSS px，高度计算不能只使用亚像素毫米线宽。 */
export function resolveTableBorderHeightMm(props: TableProps): number {
  const borders = props.borders
  const styles = [
    borders.inner,
    borders.outer,
    borders.top,
    borders.bottom,
    borders.headerBottom,
    ...Object.values(props.headerBorders ?? {}).filter(
      (value): value is TableBorderStyle => typeof value === 'object',
    ),
    ...(props.columns ?? []).flatMap((column) => {
      return [column.headerStyle?.borders, column.bodyStyle?.borders].flatMap(
        (borders) => {
          return Object.values(borders ?? {}).filter(
            (value): value is TableBorderStyle => typeof value === 'object',
          )
        },
      )
    }),
    ...Object.values(props.summary?.borders ?? {}).filter(
      (value): value is TableBorderStyle => typeof value === 'object',
    ),
  ]
  return styles.reduce((height, style) => {
    if (!style || style.width <= 0 || !isVisibleColor(style.color)) {
      return height
    }
    return Math.max(height, style.width, 1 / PX_PER_MM)
  }, 0)
}

function resolveTextHeightMm(fontSize: number, padding: number): number {
  return (
    ptToMm(Math.max(2, fontSize)) * TABLE_LINE_HEIGHT + Math.max(0, padding) * 2
  )
}

/** 表体自然行高（mm）：取实际列样式的最大内容高度，再计入边框和最小行高。 */
export function resolveRowHeightMm(props: TableProps): number {
  let contentHeight = resolveTextHeightMm(props.fontSize, props.padding)
  if (props.columns.length > 0) {
    contentHeight = props.columns.reduce((height, column) => {
      const { fontSize, paddingMm } = resolveTableBodyStyle(props, column)
      return Math.max(height, resolveTextHeightMm(fontSize, paddingMm))
    }, 0)
  }

  return Math.max(
    props.minRowHeightMm ?? 0,
    contentHeight + resolveTableBorderHeightMm(props),
  )
}

/** 表头高度（mm）：固定模式用 headerHeightMm，否则按表头字号/内边距的自然行高 */
export function resolveHeaderHeightMm(props: TableProps): number {
  if (props.headerVisible === false) {
    return 0
  }
  if (props.headerHeightMode === 'fixed' && (props.headerHeightMm ?? 0) > 0) {
    return (
      (props.headerHeightMm as number) *
      Math.max(1, props.headerRows?.length ?? 0)
    )
  }
  const fontSize = Math.max(2, props.headerFontSize ?? props.fontSize ?? 9)
  const padding = Math.max(0, props.headerPaddingMm ?? props.padding ?? 0)
  const columnHeights = props.columns.map((column) => {
    const style = resolveTableHeaderStyle(props, column)
    return resolveTextHeightMm(style.fontSize, style.paddingMm)
  })
  return (
    (Math.max(
      ptToMm(fontSize) * TABLE_LINE_HEIGHT + padding * 2,
      ...columnHeights,
    ) +
      resolveTableBorderHeightMm(props)) *
    Math.max(1, props.headerRows?.length ?? 0)
  )
}

export function resolveSummaryHeightMm(props: TableProps): number {
  const styles = [
    props.summary.style,
    ...Object.values(props.summary.columns).map((column) => column.style),
  ]
  const borderHeight = resolveTableBorderHeightMm(props)
  return Math.max(
    props.minRowHeightMm ?? 0,
    resolveTextHeightMm(props.fontSize, props.padding) + borderHeight,
    ...styles.map((style) => {
      return (
        resolveTextHeightMm(
          style?.fontSize ?? props.summary.style?.fontSize ?? props.fontSize,
          style?.paddingMm ?? props.summary.style?.paddingMm ?? props.padding,
        ) + borderHeight
      )
    }),
  )
}

/** 表格自然总高度（mm）：表头 + 数据行 + 汇总行 + 折叠外框两端的半条边框 */
export function resolveTableNaturalHeightMm(
  props: TableProps,
  rowCount: number,
): number {
  const summaryHeight = props.summary?.enabled
    ? resolveSummaryHeightMm(props)
    : 0
  const borderHeight = resolveTableBorderHeightMm(props)
  return (
    resolveHeaderHeightMm(props) +
    rowCount * resolveRowHeightMm(props) +
    summaryHeight +
    borderHeight
  )
}

/** 边框线型 → PDF dash 模式（mm） */
export function lineDashPatternMm(style: TableLineStyle): number[] {
  if (style === 'dashed') {
    return [1.6, 1]
  }
  if (style === 'dotted') {
    return [0.4, 0.9]
  }
  return []
}

/** 颜色是否可见（非透明）：边框 / 背景绘制前的统一判断 */
export function isVisibleColor(value: unknown): boolean {
  return typeof value === 'string' && !isNoColor(value)
}
