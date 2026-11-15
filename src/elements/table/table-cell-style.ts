import type { TableLayoutCell } from './table-layout'
import type { TableHAlign, TableProps, TableVAlign } from './table-style'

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

export function resolveTableCellStyle(
  props: TableProps,
  cell: TableLayoutCell,
): ResolvedTableCellStyle {
  const column = cell.column
  const override = cell.override
  const isHeader = cell.kind === 'header'
  let background = ''
  if (isHeader) {
    background = props.headerBackground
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
    ? (props.headerFontSize ?? props.fontSize)
    : (column.fontSize ?? props.fontSize)
  let paddingMm = isHeader
    ? (props.headerPaddingMm ?? props.padding)
    : props.padding
  fontSizePt = override?.fontSize ?? fontSizePt
  paddingMm = override?.paddingMm ?? paddingMm
  if (cell.blank) {
    // 留空单元格收缩为最小占位，避免撑高行
    fontSizePt = TABLE_BLANK_CELL_FONT_SIZE_PT
    paddingMm = TABLE_BLANK_CELL_PADDING_MM
  }

  return {
    align:
      override?.align ??
      (isHeader ? props.headerAlign || column.align : column.align),
    background: override?.background ?? background,
    bold:
      override?.bold ??
      (isHeader
        ? (props.headerBold ?? column.bold ?? true)
        : (column.bold ?? false)),
    color:
      override?.color ??
      (isHeader ? props.headerColor : (column.color ?? props.color)),
    fontFamily:
      override?.fontFamily ??
      (isHeader
        ? (props.headerFontFamily ?? props.fontFamily)
        : props.fontFamily),
    fontSizePt,
    paddingMm,
    vAlign:
      override?.vAlign ??
      (isHeader
        ? (props.headerVAlign ?? 'middle')
        : (column.vAlign ?? 'middle')),
    wrap:
      override?.wrap ??
      (isHeader ? (props.headerWrap ?? true) : (column.wrap ?? true)),
  }
}
