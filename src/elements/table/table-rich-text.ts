import type { RichTextLayoutOptions } from '@/core/render/rich-text-layout'

import {
  collectTextContentFonts,
  layoutTextContent,
} from '@/core/render/rich-text-layout'

import type { TableLayoutCell } from './table-layout'
import type { TableProps } from './table-style'

import { resolveTableCellStyle } from './table-cell-style'
import { TABLE_LINE_HEIGHT } from './table-style'

export function tableCellTextOptions(
  props: TableProps,
  cell: TableLayoutCell,
  width: number,
): RichTextLayoutOptions {
  const style = resolveTableCellStyle(props, cell)
  return {
    align: style.align,
    color: style.color,
    fontFamily: style.fontFamily,
    fontSize: style.fontSizePt,
    fontWeight: style.bold ? '700' : '400',
    lineHeight: TABLE_LINE_HEIGHT,
    width: Math.max(0.01, width - style.paddingMm * 2),
  }
}

export function layoutTableCellText(
  props: TableProps,
  cell: TableLayoutCell,
  width: number,
) {
  return layoutTextContent(
    { format: props.richText ? 'rich' : 'plain', value: cell.text },
    tableCellTextOptions(props, cell, width),
  )
}

export function collectTableCellFonts(
  props: TableProps,
  cell: TableLayoutCell,
) {
  return collectTextContentFonts(
    { format: props.richText ? 'rich' : 'plain', value: cell.text },
    tableCellTextOptions(props, cell, 100),
  )
}
