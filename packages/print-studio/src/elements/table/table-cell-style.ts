import type { TableLayoutCell } from './table-layout'
import type {
  TableCellOverride,
  TableColumn,
  TableHAlign,
  TableProps,
  TableVAlign,
} from './table-style'

/** 解析后的单元格最终样式，HTML / PDF 渲染直接消费；字号单位 pt，内边距单位 mm。 */
export interface ResolvedTableCellStyle {
  align: TableHAlign
  background: string
  bold: boolean
  color: string
  fontFamily: string
  fontSizePt: number
  paddingMm: number
  vAlign: TableVAlign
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

/**
 * 按布局单元格解析最终样式：行类型决定表头 / 表体基准，
 * 叠加斑马纹背景与单元格级覆盖（override），留空单元格使用占位字号与内边距。
 */
export function resolveTableCellStyle(
  props: TableProps,
  cell: TableLayoutCell,
): ResolvedTableCellStyle {
  const { column, override } = cell
  const stripe =
    cell.kind === 'body' && props.stripe && cell.sourceRowIndex % 2 === 1
  const background = stripe ? props.stripeColor : ''
  const bodyColumn = cell.kind === 'body' ? column : undefined
  const base =
    cell.kind === 'header'
      ? resolveTableHeaderStyle(props, column)
      : resolveTableBodyStyle(props, bodyColumn, background)

  return {
    align: override?.align ?? base.align,
    background: override?.background ?? base.background,
    bold: override?.bold ?? base.bold,
    color: override?.color ?? base.color,
    fontFamily: override?.fontFamily ?? base.fontFamily,
    fontSizePt: cell.blank
      ? TABLE_BLANK_CELL_FONT_SIZE_PT
      : (override?.fontSize ?? base.fontSize),
    paddingMm: cell.blank
      ? TABLE_BLANK_CELL_PADDING_MM
      : (override?.paddingMm ?? base.paddingMm),
    vAlign: override?.vAlign ?? base.vAlign,
    wrap: override?.wrap ?? base.wrap,
  }
}
