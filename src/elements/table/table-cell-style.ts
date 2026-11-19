import type { TableLayoutCell } from './table-layout'
import type {
  TableCellOverride,
  TableColumn,
  TableHAlign,
  TableProps,
  TableVAlign,
} from './table-style'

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

export const TABLE_BLANK_CELL_FONT_SIZE_PT = 2
export const TABLE_BLANK_CELL_PADDING_MM = 0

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
