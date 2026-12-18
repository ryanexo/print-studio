import type { PaddingMm } from '../../core/render/padding'
import type { TableLayoutCell } from './table-layout'
import type {
  TableCellOverride,
  TableColumn,
  TableHAlign,
  TableProps,
  TableSummary,
  TableVAlign,
} from './table-style'

/**
 * 解析后的单元格最终样式，供 HTML 与 PDF 渲染端直接消费。
 *
 * 由表级默认样式、列级样式与单元格级覆盖按优先级合并生成。
 */
export interface ResolvedTableCellStyle {
  /** 文本水平对齐方式。 */
  align: TableHAlign
  /** 单元格背景颜色（CSS 颜色字符串；空串表示透明）。 */
  background: string
  /** 是否加粗显示文本。 */
  bold: boolean
  /** 文本颜色（CSS 颜色字符串）。 */
  color: string
  /** 字体名称。 */
  fontFamily: string
  /** 字号，单位 pt；留空单元格使用 `TABLE_BLANK_CELL_FONT_SIZE_PT`。 */
  fontSizePt: number
  /** 单元格内边距，单位 mm；留空单元格使用 `TABLE_BLANK_CELL_PADDING_MM`。 */
  paddingMm: PaddingMm
  /** 文本垂直对齐方式。 */
  vAlign: TableVAlign
  /** 是否自动换行；为 `false` 时单行显示并裁剪超出内容。 */
  wrap: boolean
}

/** 留空单元格渲染时使用的字号（pt）。 */
export const TABLE_BLANK_CELL_FONT_SIZE_PT = 2
/** 留空单元格渲染时使用的内边距（mm）。 */
export const TABLE_BLANK_CELL_PADDING_MM = 0

/**
 * 解析表头单元格生效样式：列 headerStyle 逐属性优先，
 * 其后回退表头统一配置（headerXxx）与列基础属性，缺省加粗、垂直居中。
 */
export function resolveTableHeaderStyle(
  props: TableProps,
  column: TableColumn,
): Required<TableCellOverride> {
  const style = column.headerStyle
  return {
    align: style?.align ?? (props.headerAlign || column.align || 'left'),
    background: style?.background ?? props.headerBackground,
    bold: style?.bold ?? props.headerBold ?? column.bold ?? true,
    color: style?.color ?? props.headerColor,
    fontFamily: style?.fontFamily ?? props.headerFontFamily ?? props.fontFamily,
    fontSize: style?.fontSize ?? props.headerFontSize ?? props.fontSize,
    paddingMm: style?.paddingMm ?? props.headerPaddingMm ?? props.padding,
    vAlign: style?.vAlign ?? props.headerVAlign ?? 'middle',
    wrap: style?.wrap ?? props.headerWrap ?? true,
  }
}

/**
 * 解析表体单元格生效样式：列 bodyStyle 逐属性优先，
 * 其后回退表体统一配置（bodyXxx），缺省左对齐、垂直居中。
 *
 * @param background - 基础背景（如斑马纹底色）；列样式未设置背景时使用。
 */
export function resolveTableBodyStyle(
  props: TableProps,
  column?: TableColumn,
  background = '',
): Required<TableCellOverride> {
  const style = column?.bodyStyle
  return {
    align: (style?.align ?? props.bodyAlign) || 'left',
    background: style?.background ?? background,
    bold: style?.bold ?? props.bodyBold ?? false,
    color: style?.color ?? props.color,
    fontFamily: style?.fontFamily ?? props.fontFamily,
    fontSize: style?.fontSize ?? props.fontSize,
    paddingMm: style?.paddingMm ?? props.padding,
    vAlign: (style?.vAlign ?? props.bodyVAlign) || 'middle',
    wrap: style?.wrap ?? props.bodyWrap ?? true,
  }
}

/** 汇总单元格按属性继承汇总行样式，测量与输出共用同一份覆盖规则。 */
export function resolveSummaryCellOverride(
  summary: TableSummary,
  col: number,
): TableCellOverride | undefined {
  const style = summary.columns[String(col)]?.style
  if (!style && !summary.style) {
    return undefined
  }
  return {
    ...summary.style,
    ...Object.fromEntries(
      Object.entries(style ?? {}).filter(([, value]) => value !== undefined),
    ),
    align: style?.align,
    vAlign: style?.vAlign,
  }
}

/** 根据行类型、源数据行号及覆盖配置，解析单元格的有效样式。 */
export function resolveTableCellAppearance(
  props: TableProps,
  cell: Pick<
    TableLayoutCell,
    'column' | 'kind' | 'override' | 'sourceRowIndex'
  >,
): Required<TableCellOverride> {
  const { column, override } = cell
  const stripe =
    cell.kind === 'body' && props.stripe && cell.sourceRowIndex % 2 === 1
  const background = stripe ? props.stripeColor : ''
  const bodyColumn = cell.kind === 'body' ? column : undefined
  const base =
    cell.kind === 'header'
      ? resolveTableHeaderStyle(props, column)
      : resolveTableBodyStyle(props, bodyColumn, background)

  const summaryAlignment =
    cell.kind === 'summary' ? column.bodyStyle : undefined
  return {
    align: override?.align ?? summaryAlignment?.align ?? base.align,
    background: override?.background ?? base.background,
    bold: override?.bold ?? base.bold,
    color: override?.color ?? base.color,
    fontFamily: override?.fontFamily ?? base.fontFamily,
    fontSize: override?.fontSize ?? base.fontSize,
    paddingMm: override?.paddingMm ?? base.paddingMm,
    vAlign: override?.vAlign ?? summaryAlignment?.vAlign ?? base.vAlign,
    wrap: override?.wrap ?? base.wrap,
  }
}

/** 解析用于渲染的样式；占位单元格使用专用字号与内边距。 */
export function resolveTableCellStyle(
  props: TableProps,
  cell: TableLayoutCell,
): ResolvedTableCellStyle {
  const { fontSize, paddingMm, ...style } = resolveTableCellAppearance(
    props,
    cell,
  )
  return {
    ...style,
    fontSizePt: cell.blank ? TABLE_BLANK_CELL_FONT_SIZE_PT : fontSize,
    paddingMm: cell.blank ? TABLE_BLANK_CELL_PADDING_MM : paddingMm,
  }
}
