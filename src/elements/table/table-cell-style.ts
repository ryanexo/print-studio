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
    align: style?.align ?? (props.headerAlign || column.align),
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

export function resolveTableCellStyle(
  props: TableProps,
  cell: TableLayoutCell,
): ResolvedTableCellStyle {
  const column = cell.column
  const override = cell.override
  const isHeader = cell.kind === 'header'
  const header = resolveTableHeaderStyle(props, column)
  let background = ''
  if (isHeader) {
    background = header.background
  } else if (
    cell.kind === 'body' &&
    props.stripe &&
    cell.sourceRowIndex % 2 === 1
  ) {
    background = props.stripeColor
  }
  if (!isHeader) {
    background = column.background ?? background
  }

  let fontSizePt = isHeader
    ? header.fontSize
    : (column.fontSize ?? props.fontSize)
  let paddingMm = isHeader ? header.paddingMm : props.padding
  fontSizePt = override?.fontSize ?? fontSizePt
  paddingMm = override?.paddingMm ?? paddingMm
  if (cell.blank) {
    // 留空单元格收缩为最小占位，避免撑高行
    fontSizePt = TABLE_BLANK_CELL_FONT_SIZE_PT
    paddingMm = TABLE_BLANK_CELL_PADDING_MM
  }

  return {
    align: override?.align ?? (isHeader ? header.align : column.align),
    background: override?.background ?? background,
    bold: override?.bold ?? (isHeader ? header.bold : (column.bold ?? false)),
    color:
      override?.color ??
      (isHeader ? header.color : (column.color ?? props.color)),
    fontFamily:
      override?.fontFamily ?? (isHeader ? header.fontFamily : props.fontFamily),
    fontSizePt,
    paddingMm,
    vAlign:
      override?.vAlign ??
      (isHeader ? header.vAlign : (column.vAlign ?? 'middle')),
    wrap: override?.wrap ?? (isHeader ? header.wrap : (column.wrap ?? true)),
  }
}
