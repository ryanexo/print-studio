/**
 * 表格数据模型与样式求值：类型、默认值、属性归一化、行高公式。
 * 纯函数，不依赖 Vue / DOM；画布预览、HTML / PDF 解析器共用。
 *
 * 三级样式优先级：单元格样式（cellOverrides / 汇总行样式）> 列样式 > 表格默认样式。
 */

import type { Decimal } from 'decimal.js'

import type {
  DecimalDisplayFormat,
  DecimalDisplayOptions,
} from '../../core/binding-number-formats'
import type { PaddingMm } from '../../core/render/padding'
import type { TextWrapMode } from '../../core/render/text-wrap'
import type { BarcodeProps, QrCodeProps } from '../shared/media-appearance'

import { resolveDecimalDisplay } from '../../core/binding-number-formats'
import { isPlainObject } from '../../core/data-context'
import { DEFAULT_DECIMAL_ROUNDING } from '../../core/decimal-value'
import { isNoColor } from '../../core/render/color'
import { isPaddingMm, verticalPaddingMm } from '../../core/render/padding'
import { ptToMm, PX_PER_MM } from '../../core/units'
import { trans } from '../../locales/runtime'
import {
  resolveSummaryCellOverride,
  resolveTableBodyStyle,
  resolveTableHeaderStyle,
} from './table-cell-style'

/** 表体媒体列；省略 display 即为常规文本列。 */
export interface TableMediaDisplay extends Partial<
  Omit<BarcodeProps & QrCodeProps, 'value'>
> {
  /** 是否显示一维条码的可读文字；默认显示。 */
  displayValue?: boolean
  /** 图片填充方式，同独立图片元素。 */
  fit?: 'contain' | 'cover' | 'fill'
  /** 一维条码码制，默认 CODE128。 */
  format?: string
  /** 图片或条码高度；二维码为含静区的边长，单位 mm。 */
  heightMm?: number
  /** 编码内容允许的最小码元宽度（mm）；低于阈值不绘制。 */
  minModuleMm?: number
  /** 媒体的显示方式。 */
  type: 'barcode' | 'image' | 'qrcode'
  /** 图片外接框宽度，省略时随列宽（mm）。 */
  widthMm?: number
}

/** 码元尺寸的模板下限，不代表任何具体设备的可扫保证。 */
export function minModuleMm(display: TableMediaDisplay): number {
  const size = display.minModuleMm
  return typeof size === 'number' && Number.isFinite(size) && size > 0
    ? size
    : 0.15
}

/** 读取媒体在测量与绘制时共同使用的物理高度。 */
export function mediaHeightMm(display: TableMediaDisplay): number {
  const size = display.heightMm
  return typeof size === 'number' && Number.isFinite(size) && size > 0
    ? size
    : 16
}

/** 单元格、表头与汇总行的水平对齐方式：`'left'` 左对齐、`'center'` 居中、`'right'` 右对齐。 */
export type TableHAlign = 'center' | 'left' | 'right'
/** 单元格、表头与汇总行的垂直对齐方式：`'top'` 顶部对齐、`'middle'` 垂直居中、`'bottom'` 底部对齐。 */
export type TableVAlign = 'bottom' | 'middle' | 'top'
/** 表格边框线型：`'solid'` 实线、`'dashed'` 虚线、`'dotted'` 点线。 */
export type TableLineStyle = 'dashed' | 'dotted' | 'solid'
/**
 * 列宽计算模式。
 *
 * - `'weight'`：按权重分摊剩余可用宽度。
 * - `'percent'`：按表格元素总宽度的百分比计算。
 * - `'fixed'`：直接使用固定毫米宽度。
 */
export type TableWidthMode = 'fixed' | 'percent' | 'weight'
/**
 * 单元格内容格式化类型，由 `core` 层的 `formatValue` 执行。
 *
 * - `'none'`：不格式化，按原始文本输出。
 * - `'number'`：按小数位数格式化数字。
 * - `'thousand'`：千分位数字格式。
 * - `'currency'`、`'accounting'`：货币、会计格式。
 * - `'percentage'`：按原值的 100 倍显示百分比。
 * - `'date'`：按日期模式字符串格式化。
 * - `'upper'`：转为大写。
 * - `'lower'`：转为小写。
 */
export type TableCellFormatType =
  'date' | 'lower' | 'none' | 'upper' | DecimalDisplayFormat

/** 单条表格边框的样式定义，包含颜色、线型与线宽。 */
export interface TableBorderStyle {
  /** 边框颜色（CSS 颜色字符串）；默认为 `'#999999'`。 */
  color: string
  /** 边框线型；默认为 `'solid'`。 */
  style: TableLineStyle
  /** 边框线宽，单位 mm；默认为 `0.2`。 */
  width: number
}

/**
 * 表格边框模型：`mode` 控制内部分隔线的绘制范围，外框由 `outer` 与四边独立覆盖共同决定。
 *
 * `headerBottom` 用于表头底部独立分隔线（如单据表头加粗底线）。
 */
export interface TableBorders {
  /** 底部外框覆盖样式；缺省时沿用 `outer`。 */
  bottom?: TableBorderStyle
  /** 表头与表体交界处的底部边框覆盖样式；缺省时沿用内部分隔线。 */
  headerBottom?: TableBorderStyle
  /** 表头与表体区域内部的公共分隔线样式。 */
  inner: TableBorderStyle
  /** 左侧外框覆盖样式；缺省时沿用 `outer`。 */
  left?: TableBorderStyle
  /**
   * 内部分隔线绘制范围。
   *
   * - `'all'`：绘制全部内部横线与竖线。
   * - `'horizontal'`：仅绘制内部横线。
   * - `'vertical'`：仅绘制内部竖线。
   * - `'outer'`：仅绘制外框，不绘制内部线。
   * - `'none'`：不绘制内部分隔线。
   * - `'threeLine'`：绘制顶线、表头下分隔线及底线。
   */
  mode: 'all' | 'horizontal' | 'none' | 'outer' | 'threeLine' | 'vertical'
  /** 四边外框的默认边框样式。 */
  outer: TableBorderStyle
  /** 右侧外框覆盖样式；缺省时沿用 `outer`。 */
  right?: TableBorderStyle
  /** 顶部外框覆盖样式；缺省时沿用 `outer`。 */
  top?: TableBorderStyle
}

/** 单元格内容格式化配置，支持数字、千分位、金额、日期与大小写转换。 */
export interface TableCellFormat extends Partial<DecimalDisplayOptions> {
  /** 固定小数位数；`maxFractionDigits` 缺省时作为最多位数使用。 */
  digits?: number
  /** 日期格式化模式（如 `'yyyy-MM-dd'`、`'HH:mm'`），适用于 `'date'` 类型；缺省为 `'yyyy-MM-dd'`。 */
  pattern?: string
  /** 格式化类型。 */
  type: TableCellFormatType
}

/** 读取列的小数显示规则，显式最多位数优先于固定小数位。 */
export function resolveTableDecimalDisplay(
  type: DecimalDisplayFormat,
  format: TableCellFormat,
): DecimalDisplayOptions {
  return resolveDecimalDisplay(type, {
    maxFractionDigits:
      format.maxFractionDigits === undefined
        ? format.digits
        : format.maxFractionDigits,
    minFractionDigits: format.minFractionDigits,
    useGrouping: format.useGrouping,
  })
}

/** 单元格级样式覆盖（第三级优先级），用于静态默认数据单元格、列样式继承与汇总行。 */
export interface TableCellOverride {
  /** 水平对齐方式；缺省时继承上级样式。 */
  align?: TableHAlign
  /** 背景颜色（CSS 颜色字符串）；缺省时继承上级样式。 */
  background?: string
  /** 是否加粗显示文本；缺省时继承上级样式。 */
  bold?: boolean
  /** 文本颜色（CSS 颜色字符串）；缺省时继承上级样式。 */
  color?: string
  /** 字体名称；缺省时继承上级样式。 */
  fontFamily?: string
  /** 字号，单位 pt；缺省时继承上级样式。 */
  fontSize?: number
  /** 单元格内边距，单位 mm；缺省时继承上级样式。 */
  paddingMm?: PaddingMm
  /** 垂直对齐方式；缺省时继承上级样式。 */
  vAlign?: TableVAlign
  /** 是否自动换行；为 `false` 时单行显示并裁剪超出内容。 */
  wrap?: boolean
}

/** 列级样式配置，在单元格样式覆盖基础上支持该列的独立边框模型。 */
export interface TableColumnStyle extends TableCellOverride {
  /** 该列的独立边框模型；缺省时沿用表级边框。 */
  borders?: TableBorders
}

/**
 * 表格列定义：描述列标题、宽度、绑定路径、内容格式化与列级样式。
 *
 * 未显式设置的样式属性逐项回退到表级统一样式。
 */
export interface TableColumn {
  /** 列水平对齐方式；缺省时由表头/表体统一样式决定。 */
  align?: TableHAlign
  /** 列背景颜色（CSS 颜色字符串）。 */
  background?: string
  /** 数据绑定路径（相对绑定数组的当前项，如 `'name'`）；序号列或未绑定行时忽略。 */
  bind?: string
  /** 表体列级独立样式；未设置时继承表体统一样式。 */
  bodyStyle?: TableColumnStyle
  /** 列文本是否加粗。 */
  bold?: boolean
  /** 列文本颜色（CSS 颜色字符串）。 */
  color?: string
  /** 表体显示方式，不改变数据绑定与汇总语义。 */
  display?: TableMediaDisplay
  /** 列字号，单位 pt。 */
  fontSize?: number
  /** 单元格内容格式化配置（金额、日期、数字等）。 */
  format?: TableCellFormat
  /** 表头列级独立样式；未设置时继承表头统一样式。 */
  headerStyle?: TableColumnStyle
  /** 列宽上限，单位 mm；对所有 `widthMode` 生效。 */
  maxWidthMm?: number
  /** 纵向动态合并开关；开启后相邻行取值相同时按列合并单元格。 */
  mergeSame?: boolean
  /** 列宽下限，单位 mm；对所有 `widthMode` 生效。 */
  minWidthMm?: number
  /** 空值替代文本：该列单元格取值为空时显示；缺省时回退到表级 `nullText`。 */
  nullText?: string
  /** 序号列开关；开启后自动生成从 1 开始的明细行号，忽略绑定字段与静态值。 */
  rowNumber?: boolean
  /** 列标题文本，用于默认单行表头显示。 */
  title: string
  /** 列垂直对齐方式。 */
  vAlign?: TableVAlign
  /** 宽度数值：含义由 `widthMode` 决定（权重值、百分比数值或固定毫米数）；须大于 `0`，归一化缺省为 `1`。 */
  width: number
  /** 列宽计算模式；缺省为 `'weight'`。 */
  widthMode?: TableWidthMode
  /** 是否自动换行；为 `false` 时单行显示并裁剪超出内容。 */
  wrap?: boolean
}

/** 静态手动合并区域定义：以左上角单元格为锚点，结合行列跨度描述合并范围。 */
export interface TableCellMerge {
  /** 合并锚点的起始列索引（从 0 开始）。 */
  col: number
  /** 横向跨越的列数（至少为 1）。 */
  colspan: number
  /** 合并锚点的起始行索引（从 0 开始）。 */
  row: number
  /** 纵向跨越的行数（至少为 1）。 */
  rowspan: number
}

/**
 * 按字段值动态合并单元格的规则。
 *
 * 对 `columns` 指定的各列，当相邻行在 `fields` 字段（缺省为该列自身单元格值）上的取值相同且非空时合并单元格。
 */
export interface TableMergeRule {
  /** 参与合并的列索引列表（从 0 开始的非负整数）。 */
  columns: number[]
  /** 比较字段路径列表（相对行数据对象，需配合 `sourceRows` 使用）；缺省时比较该列自身单元格文本。 */
  fields?: string[]
  /** 规则类型标识，固定为 `'fields'`。 */
  type: 'fields'
}

/** 未指定汇总精度且列无数字格式时，结果最多保留的小数位数。 */
export const DEFAULT_TABLE_SUMMARY_DIGITS = 4

/** 汇总列显式指定的小数位数上限。 */
export const MAX_TABLE_SUMMARY_DIGITS = 8

/**
 * 汇总列求和结果的小数位数与舍入模式配置。
 *
 * @example
 * ```ts
 * // 截断至 2 位小数
 * const precision: TableSummaryPrecision = { digits: 2, rounding: 1 }
 * ```
 */
export interface TableSummaryPrecision {
  /** 保留的小数位数，取值范围为 `0` 到 `MAX_TABLE_SUMMARY_DIGITS`（8）之间的整数。 */
  digits: number
  /** `decimal.js` 舍入模式（`0`–`8` 整数）；缺省时使用 `DEFAULT_DECIMAL_ROUNDING`。 */
  rounding?: Decimal.Rounding
}

/** 表格汇总行（合计行）配置：支持按列配置数值求和或自定义文本。 */
export interface TableSummary {
  /** 汇总行独立边框模型；缺省时沿用表级边框。 */
  borders?: TableBorders
  /** 各列的汇总配置，键为列索引字符串（如 `'0'`、`'2'`）。 */
  columns: Record<
    string,
    {
      /** 求和结果的小数精度与舍入模式，仅在 `type` 为 `'sum'` 时生效。 */
      precision?: TableSummaryPrecision
      /** 该汇总单元格的独立样式覆盖，优先级高于 `TableSummary.style`。 */
      style?: TableCellOverride
      /** 自定义汇总文本，仅在 `type` 为 `'text'` 时生效。 */
      text?: string
      /** 汇总列行为：`'none'` 留空、`'sum'` 对该列数值求和、`'text'` 显示自定义文本。 */
      type: 'none' | 'sum' | 'text'
    }
  >
  /** 是否启用汇总行；默认为 `false`。 */
  enabled: boolean
  /** 汇总行位置：`'top'` 置于表体上方、`'bottom'` 置于表体下方；默认为 `'bottom'`。 */
  position: 'bottom' | 'top'
  /** 汇总范围：`'eachPage'` 每页显示当页小计、`'lastPage'` 仅最后一页显示全量合计；默认为 `'lastPage'`。 */
  scope: 'eachPage' | 'lastPage'
  /** 汇总行通用样式；对齐由各列表体和独立汇总单元格决定。 */
  style?: Omit<TableCellOverride, 'align' | 'vAlign'>
  /**
   * 已求值的各列汇总文本数组（按列序排列）。
   *
   * 运行时派生字段，跨页切块时由分页流程写入（`lastPage` 为全量合计，`eachPage` 为当页小计）。
   */
  values?: string[]
}

/**
 * 表格溢出承接配置。
 *
 * 当数据行数超过 `threshold` 时，本页表格按 `scope` 截断并追加一条合并整行的提示行，
 * 剩余数据交由指定模板页上的承接表格元素输出。
 */
export interface TableOverflow {
  /** 承接剩余数据的模板页表格元素 ID。 */
  elementId: string
  /** 是否启用溢出承接；默认为 `false`。 */
  enabled: boolean
  /** 本页截断后显示的提示行文本。 */
  message: string
  /** 提示行水平对齐方式；`''` 表示跟随默认对齐。 */
  messageAlign?: '' | TableHAlign
  /** 提示行垂直对齐方式；`''` 表示跟随默认对齐。 */
  messageVAlign?: '' | TableVAlign
  /** 截断范围：`'all'` 本页仅显示提示行、`'remaining'` 本页保留前 `threshold` 行加提示行；默认为 `'all'`。 */
  scope: 'all' | 'remaining'
  /** 提供承接元素的页面模板 ID。 */
  templateId: string
  /** 触发溢出承接的行数阈值（正整数）；行数超过该值时触发截断，默认为 `8`。 */
  threshold: number
}

/** 表格打印分页配置，在 `heightMode` 为 `'auto'` 且允许跨页时生效。 */
export interface TablePagination {
  /** 是否允许跨页拆分；为 `false` 时超出部分裁剪不跨页，默认为 `true`。 */
  crossPage: boolean
  /** 空白补行开关：数据不足时自动补空行至每页容量（适用于出库单、送货单等场景）；默认为 `false`。 */
  fillEmptyRows: boolean
  /** 固定行数分页开关：启用后每页行数取 `rowsPerPage`；默认为 `false`。 */
  fixedRows?: boolean
  /** 延续页表格的纵向位置模式：`'fixed'` 沿用元素原 Y 坐标、`'flow'` 对齐页面内容区顶部；默认为 `'fixed'`。 */
  positionMode?: 'fixed' | 'flow'
  /** 跨页时是否在延续页重复输出表头；默认为 `true`。 */
  repeatHeader: boolean
  /** 固定行数模式下的每页行数，同时作为空白补行的补齐目标；未指定有效值时，`fixedRows` 开启默认为 `10`，否则为 `0`。 */
  rowsPerPage: number
}

/**
 * 表格元素属性：包含表体数据、列定义、表头、边框样式、合并规则、汇总行、溢出承接与分页配置。
 *
 * @example
 * ```ts
 * const props: Partial<TableProps> = {
 *   columns: [
 *     { rowNumber: true, title: '序号', width: 12, widthMode: 'fixed' },
 *     { bind: 'name', title: '品名', width: 2 },
 *     { bind: 'amount', format: { digits: 2, type: 'currency' }, title: '金额', width: 1 },
 *   ],
 *   headerVisible: true,
 *   heightMode: 'auto',
 *   rows: [],
 * }
 * ```
 */
export interface TableProps {
  /** 表格整体背景颜色（CSS 颜色字符串）；归一化默认为 `'#ffffff'`。 */
  background: string
  /** 本次输出留空的单元格 key 列表（格式为 `kind:源行号:列号`），渲染时置空且不修改原始数据。 */
  blankCells?: string[]
  /** 表体统一水平对齐方式；`''` 或缺省时左对齐。 */
  bodyAlign?: '' | TableHAlign
  /** 表体统一加粗开关；缺省时不加粗。 */
  bodyBold?: boolean
  /** 表体统一垂直对齐方式；`''` 或缺省时垂直居中。 */
  bodyVAlign?: '' | TableVAlign
  /** 表体统一自动换行开关；缺省时开启。 */
  bodyWrap?: boolean
  /** 表级默认边框模型。 */
  borders: TableBorders
  /**
   * 设计态定界框高度，单位 mm，由数据绑定解析阶段写入。
   *
   * 输出态测量会将节点高度更新为内容自然高度，分页与超限判断以该值作为单页可用空间上限。
   */
  boxHeightMm?: number
  /**
   * 单元格级样式覆盖（第三级优先级），键为静态默认数据行的 `${row}:${col}`。
   */
  cellOverrides?: Record<string, TableCellOverride>
  /** 表体默认文本颜色（CSS 颜色字符串）；归一化默认为 `'#222222'`。 */
  color: string
  /** 表格列定义列表。 */
  columns: TableColumn[]
  /** 表格默认字体名称；归一化默认为 `'Microsoft YaHei'`。 */
  fontFamily: string
  /** 表体默认字号，单位 pt；归一化默认为 `9`。 */
  fontSize: number
  /** 表头统一水平对齐方式；`''` 或缺省时跟随各列 `align`。 */
  headerAlign?: '' | TableHAlign
  /** 表头背景颜色（CSS 颜色字符串）。 */
  headerBackground: string
  /** 表头文本是否加粗；缺省时跟随列 `bold`，均缺省为 `true`。 */
  headerBold?: boolean
  /** 表头区域独立边框模型；缺省时沿用 `borders`。 */
  headerBorders?: TableBorders
  /** 表头文本颜色（CSS 颜色字符串）。 */
  headerColor: string
  /** 表头字体名称；缺省时回退到 `fontFamily`。 */
  headerFontFamily?: string
  /** 表头字号，单位 pt；缺省时回退到 `fontSize`。 */
  headerFontSize?: number
  /** 固定表头单行高度，单位 mm；仅在 `headerHeightMode` 为 `'fixed'` 时生效。 */
  headerHeightMm?: number
  /** 表头高度模式：`'auto'` 按内容自然高度计算、`'fixed'` 使用 `headerHeightMm`。 */
  headerHeightMode?: 'auto' | 'fixed'
  /** 表头手动合并区域列表，行索引对应 `headerRows`。 */
  headerMerges?: TableCellMerge[]
  /** 表头单元格内边距，单位 mm；缺省时回退到 `padding`。 */
  headerPaddingMm?: PaddingMm
  /** 自定义多行表头文本矩阵；缺省时由各列 `title` 派生单行表头。 */
  headerRows?: string[][]
  /** 表头垂直对齐方式；缺省为 `'middle'`。 */
  headerVAlign?: TableVAlign
  /** 是否显示表头。 */
  headerVisible: boolean
  /** 表头是否自动换行；缺省为 `true`。 */
  headerWrap?: boolean
  /** 运行时布局约束：当表格自然高度小于 `minHeightMm` 时，由指定表体行吸收剩余高度。 */
  heightFill?: {
    /** 吸收剩余高度的表体行索引（从 0 开始）。 */
    bodyRow: number
    /** 溢出提示行始终按文本绘制。 */
    message?: boolean
    /** 表格目标最小总高度，单位 mm。 */
    minHeightMm: number
  }
  /** 表格高度模式：`'auto'` 按自然行高展开并支持跨页、`'fixed'` 压缩表体行高填满定界框；默认为 `'auto'`。 */
  heightMode: 'auto' | 'fixed'
  /** 分页恢复派生的媒体行高上限，不写回模板。 */
  mediaRowLimitMm?: number
  /** 按字段值动态合并单元格的规则列表。 */
  mergeRules?: TableMergeRule[]
  /** 表体静态手动合并区域列表，行索引对应静态数据行。 */
  merges?: TableCellMerge[]
  /** 最小行高下限，单位 mm；仅在 `'auto'` 高度模式下参与行高计算，默认为 `0`。 */
  minRowHeightMm?: number
  /** 表级空值默认替代文本；列级 `nullText` 优先，默认为 `''`。 */
  nullText?: string
  /** 溢出承接配置。 */
  overflow: TableOverflow
  /** 单元格默认内边距，单位 mm；归一化默认为 `1.5`。 */
  padding: PaddingMm
  /** 打印分页配置。 */
  pagination: TablePagination
  /** 已求值的表体合并区域列表（跨页切块时随块下发）；存在时直接复用而跳过规则求值。 */
  resolvedMerges?: TableCellMerge[]
  /** 已输出的源数据行偏移量，序号列与斑马纹按该偏移继续计数。 */
  rowOffset?: number
  /** 表体行文本矩阵（列序与 `columns` 对齐）；绑定求值后由 `resolveBindings` 写入。 */
  rows: string[][]
  /** 绑定求值后的原始行数据对象数组，供 `mergeRules.fields` 字段值合并读取。 */
  sourceRows?: unknown[]
  /** 静态结构快照，切回静态时还原；仅含表体的模板随动态列重排。 */
  staticBody?: Pick<TableProps, 'cellOverrides' | 'merges' | 'rows'> & {
    columns?: TableColumn[]
    headerMerges?: TableCellMerge[]
    headerRows?: string[][]
    mergeRules?: TableProps['mergeRules']
    summaryColumns?: TableSummary['columns']
    widthMm?: number
  }
  /** 是否启用斑马纹（奇偶数据行交替底色）。 */
  stripe: boolean
  /** 斑马纹奇数行背景颜色（CSS 颜色字符串）。 */
  stripeColor: string
  /** 汇总行配置。 */
  summary: TableSummary
  /** 全表文本断点规则，仅对开启自动换行的单元格生效；缺省在超宽时拆分。 */
  wrapMode?: TextWrapMode
}

/** 单元格行高倍数：预览与 PDF 输出一致，行最小高度据此可确定计算 */
export const TABLE_LINE_HEIGHT = 1.25

/** 创建默认单条边框样式：实线，颜色与宽度（mm）可定制。 */
export function defaultTableBorderStyle(
  color = '#999999',
  width = 0.2,
): TableBorderStyle {
  return { color, style: 'solid', width }
}

/** 创建默认边框模型：all 模式 + 内外统一实线。 */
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

/** 创建默认汇总行配置：关闭、置于底部、仅最后一页显示。 */
export function defaultTableSummary(): TableSummary {
  return { columns: {}, enabled: false, position: 'bottom', scope: 'lastPage' }
}

/** 创建默认分页配置：跨页开启、重复表头、固定行数关闭。 */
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
      ['all', 'horizontal', 'none', 'outer', 'threeLine', 'vertical'] as const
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

/** 无效的局部内边距按缺省处理，其余样式继续参与逐项继承。 */
function toCellStyle(raw: unknown): TableCellOverride | undefined {
  if (!isPlainObject(raw)) {
    return undefined
  }
  if (raw.paddingMm === undefined || isPaddingMm(raw.paddingMm)) {
    return raw
  }
  const style = { ...raw }
  delete style.paddingMm
  return style
}

function toColumnStyle(raw: unknown): TableColumnStyle | undefined {
  if (!isPlainObject(raw)) {
    return undefined
  }
  return {
    ...toCellStyle(raw),
    borders: isPlainObject(raw.borders) ? toBorders(raw.borders) : undefined,
  }
}

/** 只在覆盖项需要修正时复制映射，避免改写传入的模板。 */
function normalizeCellOverrides(raw: Record<string, unknown>) {
  let normalized = raw
  for (const [key, value] of Object.entries(raw)) {
    const style = toCellStyle(value)
    if (style === value) {
      continue
    }
    if (normalized === raw) {
      normalized = { ...raw }
    }
    if (style) {
      normalized[key] = style
    } else {
      delete normalized[key]
    }
  }
  return normalized
}

function toSummaryPrecision(raw: unknown): TableSummaryPrecision | undefined {
  if (
    !isPlainObject(raw) ||
    typeof raw.digits !== 'number' ||
    !Number.isInteger(raw.digits) ||
    raw.digits < 0 ||
    raw.digits > MAX_TABLE_SUMMARY_DIGITS
  ) {
    return undefined
  }
  const rounding = raw.rounding
  const validRounding =
    typeof rounding === 'number' &&
    Number.isInteger(rounding) &&
    rounding >= 0 &&
    rounding <= 8
  return {
    digits: raw.digits,
    rounding: validRounding
      ? (rounding as Decimal.Rounding)
      : DEFAULT_DECIMAL_ROUNDING,
  }
}

function toSummary(raw: unknown): TableSummary {
  if (!isPlainObject(raw)) {
    return defaultTableSummary()
  }
  const source = raw as Partial<TableSummary>
  const style = toCellStyle(source.style)
  const rowStyle = style && { ...style }
  if (rowStyle) {
    delete rowStyle.align
    delete rowStyle.vAlign
  }
  const columns: TableSummary['columns'] = {}
  if (isPlainObject(source.columns)) {
    for (const [key, value] of Object.entries(source.columns)) {
      if (!isPlainObject(value)) {
        continue
      }
      const precision =
        value.type === 'sum' ? toSummaryPrecision(value.precision) : undefined
      columns[key] = {
        ...(precision ? { precision } : {}),
        style: toCellStyle(value.style),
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
    style: rowStyle,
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

/** 归一化字段值合并规则：过滤非法项，仅保留 type 为 `fields` 且含有效列索引的规则。 */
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
  props.padding = isPaddingMm(props.padding) ? props.padding : 1.5
  if (!isPaddingMm(props.headerPaddingMm)) {
    delete props.headerPaddingMm
  }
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
  if (isPlainObject(props.cellOverrides)) {
    props.cellOverrides = normalizeCellOverrides(props.cellOverrides)
  }
  const { staticBody } = props
  if (isPlainObject(staticBody) && isPlainObject(staticBody.cellOverrides)) {
    props.staticBody = {
      ...staticBody,
      cellOverrides: normalizeCellOverrides(staticBody.cellOverrides),
    }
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
      display: ['barcode', 'image', 'qrcode'].includes(
        column.display?.type ?? '',
      )
        ? column.display
        : undefined,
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

/** 读取已归一化的表格属性，用于结构编辑、预览和输出。 */
export function asTableProps(raw: Record<string, unknown>): TableProps {
  return normalizeTableProps(raw) as unknown as TableProps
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

/** 单行文本加上下内边距的自然高度（mm），不含边框。 */
export function resolveTextHeightMm(
  fontSize: number,
  padding: PaddingMm,
): number {
  return (
    ptToMm(Math.max(2, fontSize)) * TABLE_LINE_HEIGHT +
    verticalPaddingMm(padding)
  )
}

/** 表体自然行高（mm）：取实际列样式的最大内容高度，再计入边框和最小行高。 */
export function resolveRowHeightMm(
  props: TableProps,
  includeMedia = true,
): number {
  let contentHeight = resolveTextHeightMm(props.fontSize, props.padding)
  if (props.columns.length > 0) {
    contentHeight = props.columns.reduce((height, column) => {
      const { fontSize, paddingMm } = resolveTableBodyStyle(props, column)
      if (!column.rowNumber && column.display) {
        return Math.max(
          height,
          (includeMedia ? mediaHeightMm(column.display) : 0.5) +
            verticalPaddingMm(paddingMm),
        )
      }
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
  const columnHeights = props.columns.map((column) => {
    const style = resolveTableHeaderStyle(props, column)
    return resolveTextHeightMm(style.fontSize, style.paddingMm)
  })
  const height = columnHeights.length
    ? Math.max(...columnHeights)
    : resolveTextHeightMm(
        props.headerFontSize ?? props.fontSize,
        props.headerPaddingMm ?? props.padding,
      )
  return (
    (height + resolveTableBorderHeightMm(props)) *
    Math.max(1, props.headerRows?.length ?? 0)
  )
}

/** 汇总行高度（mm）：取各汇总单元格的实际内容高度，计入边框与最小行高。 */
export function resolveSummaryHeightMm(props: TableProps): number {
  let height = 0
  for (let col = 0; col < Math.max(1, props.columns.length); col++) {
    const style = resolveSummaryCellOverride(props.summary, col)
    height = Math.max(
      height,
      resolveTextHeightMm(
        style?.fontSize ?? props.fontSize,
        style?.paddingMm ?? props.padding,
      ),
    )
  }
  return Math.max(
    props.minRowHeightMm ?? 0,
    height + resolveTableBorderHeightMm(props),
  )
}

/** 表格自然总高度（mm）：表头 + 数据行 + 汇总行 + 折叠外框两端的半条边框 */
export function resolveTableNaturalHeightMm(
  props: TableProps,
  rowCount: number,
  includeMedia = true,
): number {
  const summaryHeight = props.summary?.enabled
    ? resolveSummaryHeightMm(props)
    : 0
  const borderHeight = resolveTableBorderHeightMm(props)
  return (
    resolveHeaderHeightMm(props) +
    rowCount * resolveRowHeightMm(props, includeMedia) +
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
